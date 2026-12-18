from django.contrib.auth.models import User
from django.db import transaction
from django.db.models import Q
from rest_framework import permissions, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from . import lockout
from .audit import get_client_ip, log_action
from .models import AuditLog, Customer, Profile
from .permissions import CustomerOnly, get_profile, is_super_admin
from .serializers import AddressSerializer, CustomerAdminSerializer, RegisterSerializer
from .validators import no_html


class RegisterThrottle(AnonRateThrottle):
    scope = "register"


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([RegisterThrottle])
def register(request):
    if lockout.ip_block(get_client_ip(request)):
        return Response({"detail": lockout.blocked_response_text()}, status=403)
    data = RegisterSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    v = data.validated_data
    with transaction.atomic():
        user = User.objects.create_user(
            username=v["username"], email=v["email"], password=v["password"],
            first_name=v["first_name"], last_name=v.get("last_name", ""))
        Profile.objects.create(user=user, role=Profile.CUSTOMER, branch=None)
        Customer.objects.create(user=user, phone=v.get("phone", ""))
    log_action(request, "CUSTOMER_REGISTER", f"{user.username} <{user.email}>", user=user)
    token = Token.objects.create(user=user)
    log_action(request, "LOGIN_SUCCESS", "after registration", user=user)
    return Response({"token": token.key}, status=201)


def my_customer(request):
    customer, _ = Customer.objects.get_or_create(user=request.user)
    return customer


@api_view(["GET", "PATCH"])
@permission_classes([CustomerOnly])
def my_profile(request):
    customer = my_customer(request)
    if request.method == "PATCH":
        phone = str(request.data.get("phone", customer.phone)).strip()
        no_html(phone)
        customer.phone = phone[:30]
        customer.save()
        log_action(request, "CUSTOMER_PROFILE_UPDATE", "phone")
    return Response(CustomerAdminSerializer(customer).data)


@api_view(["GET"])
@permission_classes([CustomerOnly])
def my_activity(request):
    rows = AuditLog.objects.filter(user=request.user).order_by("-timestamp")[:30]
    return Response([{"id": r.id, "timestamp": r.timestamp, "action": r.action, "ip_address": r.ip_address}
                     for r in rows])


class AddressViewSet(viewsets.ModelViewSet):
    serializer_class = AddressSerializer
    permission_classes = [CustomerOnly]

    def get_queryset(self):
        return my_customer(self.request).addresses.all()

    def perform_create(self, serializer):
        customer = my_customer(self.request)
        if customer.addresses.count() >= 10:
            raise PermissionDenied("You can save up to 10 addresses.")
        first = not customer.addresses.exists()
        address = serializer.save(customer=customer, is_default=serializer.validated_data.get("is_default") or first)
        self._only_one_default(address)
        log_action(self.request, "ADDRESS_ADD", address.label)

    def perform_update(self, serializer):
        address = serializer.save()
        self._only_one_default(address)
        log_action(self.request, "ADDRESS_UPDATE", address.label)

    def perform_destroy(self, instance):
        log_action(self.request, "ADDRESS_DELETE", instance.label)
        instance.delete()

    @staticmethod
    def _only_one_default(address):
        if address.is_default:
            address.customer.addresses.exclude(pk=address.pk).update(is_default=False)


class CustomerViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = CustomerAdminSerializer

    def get_queryset(self):
        user = self.request.user
        qs = Customer.objects.select_related("user").prefetch_related("addresses").order_by("-created_at")
        if not is_super_admin(user):
            profile = get_profile(user)
            if profile.role != Profile.BRANCH_ADMIN:
                raise PermissionDenied("Only admins can view customers.")
            qs = qs.filter(orders__branch_id=profile.branch_id).distinct()
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(user__username__icontains=search) | Q(user__email__icontains=search))
        return qs

    def _set_active(self, request, active):
        if not is_super_admin(request.user):
            raise PermissionDenied("Only Super Admin can block or unblock customers.")
        customer = self.get_object()
        customer.user.is_active = active
        customer.user.save(update_fields=["is_active"])
        if not active:
            Token.objects.filter(user=customer.user).delete()
        log_action(request, "CUSTOMER_ACTIVATE" if active else "CUSTOMER_DEACTIVATE", customer.user.username)
        return Response(self.get_serializer(customer).data)

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        return self._set_active(request, False)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        return self._set_active(request, True)
