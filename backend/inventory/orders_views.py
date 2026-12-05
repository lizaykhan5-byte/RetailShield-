from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.db.models import Q
from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from .audit import log_action
from .models import Order, Payment, Profile
from .permissions import get_profile, is_super_admin
from .notify import notify
from .models import Notification
from .shop_views import new_reference, order_data, restock_and_refund
from .validators import no_html


def is_admin(user):
    return get_profile(user).role in (Profile.SUPER_ADMIN, Profile.BRANCH_ADMIN)


def read_reason(request):
    reason = str(request.data.get("reason") or "").strip()[:255]
    if len(reason) < 3:
        raise ValidationError({"reason": ["Write a short reason."]})
    no_html(reason)
    return reason


def tell_customer(order, title, message=""):
    notify([order.customer.user], Notification.ORDER, title, message, "/my-orders")


def paid_and_refunded(order):
    payments = list(order.payments.all())
    paid = sum((p.amount for p in payments if p.kind == Payment.PAYMENT and p.status == Payment.PAID), Decimal("0"))
    refunded = sum((p.amount for p in payments if p.kind == Payment.REFUND), Decimal("0"))
    return paid, refunded


class OrderViewSet(viewsets.ReadOnlyModelViewSet):

    def get_queryset(self):
        qs = Order.objects.select_related("branch", "customer__user", "handled_by").prefetch_related("items", "payments")
        params = self.request.query_params
        if params.get("status") in dict(Order.STATUS_CHOICES):
            qs = qs.filter(status=params["status"])
        search = params.get("search")
        if search:
            number = search.upper().replace("ORD-", "")
            q = Q(customer__user__username__icontains=search) | Q(delivery_city__icontains=search)
            if number.isdigit():
                q |= Q(pk=int(number))
            qs = qs.filter(q)
        if is_super_admin(self.request.user):
            if (params.get("branch") or "").isdigit():
                qs = qs.filter(branch_id=int(params["branch"]))
            return qs
        return qs.filter(branch_id=get_profile(self.request.user).branch_id)

    def list(self, request, *args, **kwargs):
        return Response([order_data(o, staff=True) for o in self.get_queryset()[:500]])

    def retrieve(self, request, *args, **kwargs):
        return Response(order_data(self.get_object(), staff=True))

    def _locked(self):
        order = self.get_object()
        return Order.objects.select_for_update().select_related("branch").get(pk=order.pk)

    @action(detail=True, methods=["post"])
    def status(self, request, pk=None):
        with transaction.atomic():
            order = self._locked()
            if order.status not in Order.FLOW or order.status == Order.DELIVERED:
                raise ValidationError({"detail": f"A {order.get_status_display().lower()} order can't be changed."})
            wanted = request.data.get("status")
            next_status = Order.FLOW[Order.FLOW.index(order.status) + 1]
            if wanted != next_status:
                raise ValidationError({"status": [f"The next step for this order is '{next_status}'."]})
            old = order.status
            order.status = next_status
            order.handled_by = request.user
            order.save()
            if next_status == Order.DELIVERED and order.payment_method == Order.COD:
                order.payments.filter(kind=Payment.PAYMENT, status=Payment.PENDING).update(
                    status=Payment.PAID, recorded_by=request.user, note="Cash collected on delivery")
        log_action(request, "ORDER_STATUS", f"{order.number}: {old} -> {next_status}", branch=order.branch)
        tell_customer(order, f"Your order {order.number} is {order.get_status_display().lower()}")
        return Response(order_data(order, staff=True))

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        if not is_admin(request.user):
            raise PermissionDenied("Only an admin can cancel an order.")
        reason = read_reason(request)
        with transaction.atomic():
            order = self._locked()
            if order.status in (Order.DELIVERED, Order.CANCELLED):
                raise ValidationError({"detail": f"A {order.get_status_display().lower()} order can't be cancelled."})
            restock_and_refund(request, order, reason)
        log_action(request, "ORDER_CANCELLED", f"{order.number} by staff: {reason}", branch=order.branch)
        tell_customer(order, f"Your order {order.number} was cancelled", reason)
        return Response(order_data(order, staff=True))

    @action(detail=True, methods=["post"])
    def payment(self, request, pk=None):
        with transaction.atomic():
            order = self._locked()
            if order.status == Order.CANCELLED:
                raise ValidationError({"detail": "This order is cancelled."})
            pending = order.payments.select_for_update().filter(kind=Payment.PAYMENT, status=Payment.PENDING).first()
            if pending is None:
                raise ValidationError({"detail": "There is no unpaid amount on this order."})
            bank_ref = str(request.data.get("note") or "")[:120]
            no_html(bank_ref)
            pending.status = Payment.PAID
            pending.recorded_by = request.user
            pending.note = bank_ref or "Payment received"
            pending.save()
        log_action(request, "PAYMENT_RECORDED", f"{order.number}: Rs {pending.amount:,.2f} ({pending.reference})",
                   branch=order.branch)
        return Response(order_data(order, staff=True))

    @action(detail=True, methods=["post"])
    def refund(self, request, pk=None):
        if not is_admin(request.user):
            raise PermissionDenied("Only an admin can refund.")
        reason = read_reason(request)
        try:
            amount = Decimal(str(request.data.get("amount"))).quantize(Decimal("0.01"))
        except (InvalidOperation, ValueError):
            raise ValidationError({"amount": ["Enter an amount."]})
        with transaction.atomic():
            order = self._locked()
            paid, refunded = paid_and_refunded(order)
            if amount <= 0 or amount > paid - refunded:
                raise ValidationError({"amount": [f"You can refund between Rs 0.01 and Rs {paid - refunded:,.2f}."]})
            refund = Payment.objects.create(order=order, kind=Payment.REFUND, method=order.payment_method,
                                            amount=amount, status=Payment.REFUNDED, reference=new_reference(),
                                            recorded_by=request.user, note=reason)
        log_action(request, "PAYMENT_REFUND", f"{order.number}: Rs {amount:,.2f} ({refund.reference}) {reason}",
                   branch=order.branch)
        tell_customer(order, f"Refund of Rs {amount:,.0f} for {order.number}", reason)
        return Response(order_data(order, staff=True))


class PaymentViewSet(viewsets.ReadOnlyModelViewSet):

    def get_queryset(self):
        qs = Payment.objects.select_related("order__branch", "order__customer__user", "recorded_by")
        params = self.request.query_params
        if params.get("status") in dict(Payment.STATUS_CHOICES):
            qs = qs.filter(status=params["status"])
        if params.get("kind") in dict(Payment.KIND_CHOICES):
            qs = qs.filter(kind=params["kind"])
        search = params.get("search")
        if search:
            qs = qs.filter(Q(reference__icontains=search) | Q(order__customer__user__username__icontains=search))
        if is_super_admin(self.request.user):
            if (params.get("branch") or "").isdigit():
                qs = qs.filter(order__branch_id=int(params["branch"]))
            return qs
        return qs.filter(order__branch_id=get_profile(self.request.user).branch_id)

    @staticmethod
    def row(p):
        return {"id": p.id, "reference": p.reference, "kind": p.kind, "method": p.method,
                "method_label": p.get_method_display(), "amount": p.amount, "status": p.status,
                "note": p.note, "created_at": p.created_at, "order": p.order_id, "order_number": p.order.number,
                "branch_name": p.order.branch.name, "customer": p.order.customer.user.username,
                "recorded_by": p.recorded_by.username if p.recorded_by else None}

    def list(self, request, *args, **kwargs):
        rows = list(self.get_queryset()[:1000])
        received = sum((p.amount for p in rows if p.kind == Payment.PAYMENT and p.status == Payment.PAID), Decimal("0"))
        refunded = sum((p.amount for p in rows if p.kind == Payment.REFUND), Decimal("0"))
        pending = sum((p.amount for p in rows if p.kind == Payment.PAYMENT and p.status == Payment.PENDING), Decimal("0"))
        return Response({"results": [self.row(p) for p in rows],
                         "totals": {"received": received, "refunded": refunded, "pending": pending,
                                    "net": received - refunded}})

    def retrieve(self, request, *args, **kwargs):
        return Response(self.row(self.get_object()))
