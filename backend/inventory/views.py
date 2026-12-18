from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import permissions, serializers, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action, api_view, permission_classes, throttle_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from . import lockout
from .audit import get_client_ip, log_action
from django.conf import settings

from .images import check_image
from .models import AuditLog, Branch, Product, Profile, PurchaseOrder, StockMovement, StockTransfer, Supplier
from .permissions import get_profile, is_super_admin
from .notify import branch_team, notify
from .models import Notification
from .stock import move_stock
from .serializers import (BranchSerializer, CreateUserSerializer, PasswordSerializer, ProductSerializer,
                          PurchaseOrderSerializer, StockTransferSerializer, SupplierSerializer, UserSerializer)

class LoginRateThrottle(AnonRateThrottle):
    def allow_request(self, request, view):
        allowed = super().allow_request(request, view)
        if not allowed:
            log_action(request, "LOGIN_RATE_LIMITED", "More than 20 login requests in 1 minute from this IP")
        return allowed


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([LoginRateThrottle])
def login(request):
    username = (request.data.get("username") or "").strip()
    password = request.data.get("password") or ""
    if not username or not password:
        return Response({"detail": "Username (or email) and password are required."}, status=400)
    if "@" in username:
        match = User.objects.filter(email__iexact=username).values_list("username", flat=True)
        if len(match) == 1:
            username = match[0]

    ip = get_client_ip(request)
    known_user = User.objects.filter(username=username).first()
    if lockout.ip_block(ip):
        log_action(request, "LOGIN_IP_BLOCKED", f"Login refused, {ip} is blocked", user=known_user, username=username)
        return Response({"detail": lockout.blocked_response_text()}, status=status.HTTP_403_FORBIDDEN)

    state, until, lock = lockout.account_state(username)
    if state == "long":
        log_action(request, "LOGIN_BLOCKED", "Account is locked after a repeated attack", user=known_user, username=username)
        return Response({"detail": "This account is locked for security reasons. Please contact the Super Admin."},
                        status=status.HTTP_429_TOO_MANY_REQUESTS)
    if state == "locked":
        minutes = max(1, int((until - timezone.now()).total_seconds() // 60) + 1)
        log_action(request, "LOGIN_BLOCKED", "Account locked after too many failed attempts",
                   user=known_user, username=username)
        return Response({"detail": f"Too many failed attempts. Try again in {minutes} minutes."},
                        status=status.HTTP_429_TOO_MANY_REQUESTS)

    user = authenticate(request, username=username, password=password)
    if user is None:
        reason = "Wrong password"
        if known_user is None:
            reason = "Unknown username"
        elif not known_user.is_active:
            reason = "Account is deactivated"
        if state == "after_lock":
            tries = lockout.failures_since(until, username=username) + 1
            log_action(request, "LOGIN_FAILED",
                       f"{reason} after the lock ended ({tries}/{lockout.SECOND_CHANCE_ATTEMPTS})",
                       user=known_user, username=username)
            if tries >= lockout.SECOND_CHANCE_ATTEMPTS:
                lockout.block_ip(request, ip, username, username, known_user,
                                 f"{tries} more wrong passwords on '{username}' after its lock ended")
                return Response({"detail": lockout.blocked_response_text()}, status=status.HTTP_403_FORBIDDEN)
        else:
            tries = lockout.first_window_failures(username) + 1
            log_action(request, "LOGIN_FAILED", f"{reason} ({tries}/{lockout.MAX_FAILED_ATTEMPTS})",
                       user=known_user, username=username)
        repeat = lockout.ip_repeat_lock(ip)
        if repeat:
            lockout.block_ip(request, ip, username, repeat.username, known_user,
                             f"{lockout.SECOND_CHANCE_ATTEMPTS} more wrong passwords from the same IP after '{repeat.username}' was unlocked")
            return Response({"detail": lockout.blocked_response_text()}, status=status.HTTP_403_FORBIDDEN)
        if state == "ok" and tries >= lockout.MAX_FAILED_ATTEMPTS:
            log_action(request, "ACCOUNT_LOCKED",
                       f"Locked for {lockout.LOCKOUT_MINUTES} minutes after {tries} wrong passwords",
                       user=known_user, username=username)
            return Response({"detail": f"Too many failed attempts. Try again in {lockout.LOCKOUT_MINUTES} minutes."},
                            status=status.HTTP_429_TOO_MANY_REQUESTS)
        return Response({"detail": "Wrong username/email or password."}, status=400)

    branch = getattr(getattr(user, "profile", None), "branch", None)
    if branch is not None and not branch.is_active:
        log_action(request, "LOGIN_FAILED", f"Branch {branch.name} is closed", user=user)
        return Response({"detail": "Your branch is closed. Please contact the Super Admin."}, status=403)

    token, _ = Token.objects.get_or_create(user=user)
    log_action(request, "LOGIN_SUCCESS", user=user)
    return Response({"token": token.key})


@api_view(["POST"])
def unlock_account(request):
    if not is_super_admin(request.user):
        raise PermissionDenied("Only Super Admin can unlock accounts.")
    username = (request.data.get("username") or "").strip()
    if not username:
        return Response({"detail": "Username is required."}, status=400)
    log_action(request, "ACCOUNT_UNLOCKED", f"Unlocked {username}", username=username)
    return Response({"detail": f"{username} is unlocked."})


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def logout(request):
    log_action(request, "LOGOUT")
    Token.objects.filter(user=request.user).delete()
    return Response({"detail": "Logged out."})


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def me(request):
    profile = get_profile(request.user)
    return Response({
        "username": request.user.username,
        "email": request.user.email,
        "first_name": request.user.first_name,
        "last_name": request.user.last_name,
        "role": profile.role,
        "branch": profile.branch.name if profile.branch else ("Online shop" if profile.role == "customer" else "All branches"),
    })


class AuditLogSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True, default="-")

    class Meta:
        model = AuditLog
        fields = ["id", "timestamp", "username", "branch_name", "action", "details", "ip_address"]


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        profile = get_profile(self.request.user)
        if profile.role == "super_admin":
            return AuditLog.objects.select_related("branch")
        if profile.role == "branch_admin" and settings.BRANCH_ADMIN_CAN_VIEW_LOGS:
            return AuditLog.objects.filter(branch_id=profile.branch_id).select_related("branch")
        raise PermissionDenied("Only the Super Admin can view audit logs.")


class BranchViewSet(viewsets.ModelViewSet):
    serializer_class = BranchSerializer
    http_method_names = ["get", "post", "put", "patch", "head", "options"]

    def get_queryset(self):
        return Branch.objects.all().order_by("name")

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.method not in permissions.SAFE_METHODS and not is_super_admin(request.user):
            raise PermissionDenied("Only Super Admin can add or change branches.")

    def perform_create(self, serializer):
        branch = serializer.save()
        log_action(self.request, "BRANCH_CREATE", f"{branch.name} ({branch.city})", branch=branch)

    def perform_update(self, serializer):
        old_name = serializer.instance.name
        branch = serializer.save()
        log_action(self.request, "BRANCH_UPDATE", f"{old_name} -> {branch.name} ({branch.city})", branch=branch)


class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer

    def get_queryset(self):
        qs = Product.objects.select_related("branch").order_by("name")
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(sku__icontains=search))
        category = self.request.query_params.get("category")
        if category and category.isdigit():
            qs = qs.filter(category_id=int(category))
        if is_super_admin(self.request.user):
            return qs
        return qs.filter(branch_id=get_profile(self.request.user).branch_id)

    def perform_create(self, serializer):
        user = self.request.user
        if is_super_admin(user):
            if not serializer.validated_data.get("branch"):
                raise PermissionDenied("Super Admin must choose a branch.")
            product = serializer.save()
        else:
            product = serializer.save(branch=get_profile(user).branch)
        if product.stock:
            StockMovement.objects.create(product=product, branch=product.branch, kind=StockMovement.OPENING,
                                         change=product.stock, balance_after=product.stock, user=user)
        log_action(self.request, "PRODUCT_CREATE", f"{product.name} (SKU {product.sku}) in {product.branch.name}",
                   branch=product.branch)

    def perform_update(self, serializer):
        user = self.request.user
        old_stock = serializer.instance.stock
        if is_super_admin(user):
            product = serializer.save()
        else:
            product = serializer.save(branch=get_profile(user).branch)
        if product.stock != old_stock:
            StockMovement.objects.create(product=product, branch=product.branch, kind=StockMovement.ADJUSTMENT,
                                         change=product.stock - old_stock, balance_after=product.stock,
                                         note="Edited on the Products page", user=user)
        log_action(self.request, "PRODUCT_UPDATE", f"{product.name}: price {product.price}, stock {product.stock}",
                   branch=product.branch)

    def perform_destroy(self, instance):
        if get_profile(self.request.user).role == "staff":
            raise PermissionDenied("Only admins can delete products.")
        if instance.sales.exists() or instance.transfers_out.exists() or instance.purchaseorderitem_set.exists():
            raise ValidationError({"detail": "This product has sales, transfer or order history, so it cannot be "
                                             "deleted. Set its stock to 0 instead."})
        log_action(self.request, "PRODUCT_DELETE", f"{instance.name} (SKU {instance.sku}) from {instance.branch.name}",
                   branch=instance.branch)
        instance.delete()

    @action(detail=True, methods=["post"])
    def adjust(self, request, pk=None):
        if get_profile(request.user).role == Profile.STAFF:
            raise PermissionDenied("Only admins can adjust stock.")
        try:
            change = int(request.data.get("change"))
        except (TypeError, ValueError):
            raise ValidationError({"change": ["Enter a whole number, e.g. 10 or -3."]})
        reason = str(request.data.get("reason") or "").strip()
        if not reason or "<" in reason or ">" in reason or len(reason) > 200:
            raise ValidationError({"reason": ["Write a short reason (no < or >)."]})
        if change == 0 or abs(change) > 100000:
            raise ValidationError({"change": ["Change must not be 0."]})
        with transaction.atomic():
            product = Product.objects.select_for_update().get(pk=self.get_object().pk)
            move_stock(product, change, StockMovement.ADJUSTMENT, request.user, reason)
        log_action(request, "STOCK_ADJUST", f"{product.name}: {change:+d} ({reason}), now {product.stock}",
                   branch=product.branch)
        return Response(self.get_serializer(product).data)

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        product = self.get_object()
        rows = product.movements.select_related("user")[:200]
        return Response([{"id": m.id, "created_at": m.created_at, "kind": m.kind, "kind_label": m.get_kind_display(),
                          "change": m.change, "balance_after": m.balance_after, "note": m.note,
                          "user": m.user.username if m.user else "system"} for m in rows])

    @action(detail=True, methods=["post", "delete"])
    def image(self, request, pk=None):
        product = self.get_object()
        if request.method == "DELETE":
            product.image.delete(save=True)
            log_action(request, "PRODUCT_IMAGE_REMOVED", product.name, branch=product.branch)
            return Response(self.get_serializer(product).data)
        upload = check_image(request.FILES.get("image"))
        if product.image:
            product.image.delete(save=False)
        product.image.save(upload.name, upload, save=True)
        log_action(request, "PRODUCT_IMAGE_UPLOADED", f"{product.name}: {product.image.name}", branch=product.branch)
        return Response(self.get_serializer(product).data)


class StockTransferViewSet(viewsets.ModelViewSet):
    serializer_class = StockTransferSerializer
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        qs = StockTransfer.objects.select_related("product", "from_branch", "to_branch", "requested_by", "handled_by")
        if is_super_admin(self.request.user):
            return qs
        branch_id = get_profile(self.request.user).branch_id
        return qs.filter(Q(from_branch_id=branch_id) | Q(to_branch_id=branch_id))

    def perform_create(self, serializer):
        user = self.request.user
        product = serializer.validated_data["product"]
        to_branch = serializer.validated_data["to_branch"]
        quantity = serializer.validated_data["quantity"]

        if not is_super_admin(user) and product.branch_id != get_profile(user).branch_id:
            raise PermissionDenied("You can only transfer products from your own branch.")
        if to_branch.id == product.branch_id:
            raise PermissionDenied("Destination must be a different branch.")
        if not to_branch.is_active:
            raise PermissionDenied("That branch is closed.")
        if quantity > product.stock:
            raise PermissionDenied(f"Only {product.stock} in stock.")

        transfer = serializer.save(from_branch=product.branch, requested_by=user)
        log_action(self.request, "TRANSFER_REQUEST",
                   f"#{transfer.id}: {quantity} x {product.name} {product.branch.name} -> {to_branch.name}")
        notify(branch_team(to_branch.id, admins_only=True), Notification.TRANSFER,
               f"Transfer request from {product.branch.name}", f"{quantity} x {product.name}. Accept or reject it.",
               "/transfers")

    def _check_receiver(self, transfer):
        user = self.request.user
        profile = get_profile(user)
        if transfer.status != StockTransfer.PENDING:
            raise PermissionDenied("This transfer is already handled.")
        if is_super_admin(user):
            return
        if profile.role != "branch_admin" or profile.branch_id != transfer.to_branch_id:
            raise PermissionDenied("Only the receiving branch admin can do this.")

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        transfer = self.get_object()
        self._check_receiver(transfer)

        with transaction.atomic():
            source = Product.objects.select_for_update().get(pk=transfer.product_id)
            if source.stock < transfer.quantity:
                raise PermissionDenied(f"Sending branch now has only {source.stock} in stock.")
            move_stock(source, -transfer.quantity, StockMovement.TRANSFER_OUT, request.user,
                       f"Transfer #{transfer.id} to {transfer.to_branch.name}")

            target, _ = Product.objects.select_for_update().get_or_create(
                branch=transfer.to_branch, sku=source.sku,
                defaults={"name": source.name, "price": source.price, "cost_price": source.cost_price,
                          "category": source.category, "description": source.description, "stock": 0},
            )
            move_stock(target, transfer.quantity, StockMovement.TRANSFER_IN, request.user,
                       f"Transfer #{transfer.id} from {transfer.from_branch.name}")

            transfer.status = StockTransfer.RECEIVED
            transfer.handled_by = request.user
            transfer.handled_at = timezone.now()
            transfer.save()

        log_action(request, "TRANSFER_RECEIVED",
                   f"#{transfer.id}: {transfer.quantity} x {source.name} into {transfer.to_branch.name}")
        notify(branch_team(transfer.from_branch_id), Notification.TRANSFER, f"Transfer #{transfer.id} received",
               f"{transfer.to_branch.name} received {transfer.quantity} x {source.name}.", "/transfers")
        return Response(self.get_serializer(transfer).data)

    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        transfer = self.get_object()
        self._check_receiver(transfer)
        transfer.status = StockTransfer.REJECTED
        transfer.handled_by = request.user
        transfer.handled_at = timezone.now()
        transfer.save()
        log_action(request, "TRANSFER_REJECTED", f"#{transfer.id}: {transfer.product.name}")
        notify(branch_team(transfer.from_branch_id), Notification.TRANSFER, f"Transfer #{transfer.id} rejected",
               f"{transfer.to_branch.name} rejected {transfer.quantity} x {transfer.product.name}.", "/transfers")
        return Response(self.get_serializer(transfer).data)


class SupplierViewSet(viewsets.ModelViewSet):
    serializer_class = SupplierSerializer
    queryset = Supplier.objects.all().order_by("name")

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.method not in permissions.SAFE_METHODS and not is_super_admin(request.user):
            raise PermissionDenied("Only Super Admin can manage suppliers.")

    def perform_create(self, serializer):
        supplier = serializer.save()
        log_action(self.request, "SUPPLIER_CREATE", supplier.name)

    def perform_update(self, serializer):
        supplier = serializer.save()
        log_action(self.request, "SUPPLIER_UPDATE", supplier.name)

    def perform_destroy(self, instance):
        if instance.purchase_orders.exists():
            raise PermissionDenied("This supplier has purchase orders, so it cannot be deleted.")
        log_action(self.request, "SUPPLIER_DELETE", instance.name)
        instance.delete()


class PurchaseOrderViewSet(viewsets.ModelViewSet):
    serializer_class = PurchaseOrderSerializer
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        qs = PurchaseOrder.objects.select_related("branch", "supplier", "created_by", "approved_by").prefetch_related("items__product")
        if is_super_admin(self.request.user):
            return qs
        return qs.filter(branch_id=get_profile(self.request.user).branch_id)

    def perform_create(self, serializer):
        user = self.request.user
        if is_super_admin(user):
            branch = serializer.validated_data.get("branch")
            if not branch:
                raise PermissionDenied("Super Admin must choose a branch.")
        else:
            branch = get_profile(user).branch
        for item in serializer.validated_data["items"]:
            if item["product"].branch_id != branch.id:
                raise PermissionDenied(f"{item['product'].name} is not a product of {branch.name}.")
        order = serializer.save(branch=branch, created_by=user)
        log_action(self.request, "PO_CREATE", f"PO-{order.id} to {order.supplier.name}, total Rs {order.total}")

    def _require_admin(self, order, allowed_status):
        user = self.request.user
        profile = get_profile(user)
        if order.status != allowed_status:
            raise PermissionDenied(f"Order is {order.status}, expected {allowed_status}.")
        if is_super_admin(user):
            return
        if profile.role != "branch_admin" or profile.branch_id != order.branch_id:
            raise PermissionDenied("Only this branch's admin can do this.")

    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        order = self.get_object()
        self._require_admin(order, PurchaseOrder.DRAFT)
        order.status = PurchaseOrder.APPROVED
        order.approved_by = request.user
        order.save()
        log_action(request, "PO_APPROVE", f"PO-{order.id}")
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        order = self.get_object()
        if order.status not in (PurchaseOrder.DRAFT, PurchaseOrder.APPROVED):
            raise PermissionDenied("Only draft or approved orders can be cancelled.")
        self._require_admin(order, order.status)
        order.status = PurchaseOrder.CANCELLED
        order.save()
        log_action(request, "PO_CANCEL", f"PO-{order.id}")
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=["post"])
    def receive(self, request, pk=None):
        order = self.get_object()
        self._require_admin(order, PurchaseOrder.APPROVED)
        with transaction.atomic():
            for item in order.items.select_related("product"):
                product = Product.objects.select_for_update().get(pk=item.product_id)
                move_stock(product, item.quantity, StockMovement.PURCHASE, request.user,
                           f"PO-{order.id} from {order.supplier.name}")
            order.status = PurchaseOrder.RECEIVED
            order.save()
        log_action(request, "PO_RECEIVE", f"PO-{order.id}: stock added to {order.branch.name}")
        return Response(self.get_serializer(order).data)


class UserViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = UserSerializer

    def get_queryset(self):
        profile = get_profile(self.request.user)
        qs = (User.objects.select_related("profile__branch").filter(profile__isnull=False)
              .exclude(profile__role=Profile.CUSTOMER).order_by("username"))
        if profile.role == Profile.SUPER_ADMIN:
            return qs
        if profile.role == Profile.BRANCH_ADMIN:
            return qs.filter(profile__branch_id=profile.branch_id)
        raise PermissionDenied("Only admins can manage users.")

    def create(self, request):
        me = get_profile(request.user)
        if me.role == Profile.STAFF:
            raise PermissionDenied("Only admins can add users.")
        data = CreateUserSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        role = data.validated_data["role"]
        branch = data.validated_data.get("branch")

        if me.role == Profile.BRANCH_ADMIN:
            if role != Profile.STAFF:
                raise PermissionDenied("Branch Admin can only add Staff users.")
            branch = me.branch
        elif branch is None:
            raise PermissionDenied("Choose a branch for the new user.")

        with transaction.atomic():
            user = User.objects.create_user(
                username=data.validated_data["username"],
                password=data.validated_data["password"],
                email=data.validated_data.get("email", ""),
                first_name=data.validated_data.get("first_name", ""),
                last_name=data.validated_data.get("last_name", ""),
            )
            Profile.objects.create(user=user, role=role, branch=branch)
        log_action(request, "USER_CREATE", f"{user.username} as {role} in {branch.name}", branch=branch)
        return Response(UserSerializer(user).data, status=201)

    def _target(self):
        target = self.get_object()
        me = get_profile(self.request.user)
        if target == self.request.user:
            raise PermissionDenied("You cannot change your own account here.")
        if target.profile.role == Profile.SUPER_ADMIN:
            raise PermissionDenied("Super Admin accounts cannot be changed here.")
        if me.role == Profile.BRANCH_ADMIN and target.profile.role != Profile.STAFF:
            raise PermissionDenied("Branch Admin can only change Staff users.")
        return target

    @action(detail=True, methods=["post"])
    def deactivate(self, request, pk=None):
        target = self._target()
        target.is_active = False
        target.save()
        Token.objects.filter(user=target).delete()
        log_action(request, "USER_DEACTIVATE", target.username, branch=target.profile.branch)
        return Response(UserSerializer(target).data)

    @action(detail=True, methods=["post"])
    def activate(self, request, pk=None):
        target = self._target()
        target.is_active = True
        target.save()
        log_action(request, "USER_ACTIVATE", target.username, branch=target.profile.branch)
        return Response(UserSerializer(target).data)

    @action(detail=True, methods=["post"], url_path="reset-password")
    def reset_password(self, request, pk=None):
        target = self._target()
        data = PasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            validate_password(data.validated_data["password"], target)
        except DjangoValidationError as e:
            raise ValidationError({"password": e.messages})
        target.set_password(data.validated_data["password"])
        target.save()
        Token.objects.filter(user=target).delete()
        log_action(request, "USER_PASSWORD_RESET", target.username, branch=target.profile.branch)
        return Response({"detail": f"Password changed for {target.username}."})
