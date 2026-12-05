import uuid
from decimal import Decimal

from django.db import transaction
from django.db.models import Q
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.response import Response

from .audit import log_action
from .customer_views import my_customer
from .models import Branch, CartItem, Category, Order, OrderItem, Payment, Product, StockMovement
from .permissions import CustomerOnly
from .notify import branch_team, notify
from .models import Notification
from .stock import move_stock
from .validators import no_html

FREE_DELIVERY_FROM = Decimal("3000")
DELIVERY_FEE = Decimal("150")
MAX_QTY = 50


def delivery_fee(subtotal):
    return Decimal("0") if subtotal >= FREE_DELIVERY_FROM or subtotal == 0 else DELIVERY_FEE


def new_reference():
    return "TXN-" + uuid.uuid4().hex[:10].upper()


class ShopProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True, default="")
    image_url = serializers.SerializerMethodField()
    branch_name = serializers.CharField(source="branch.name", read_only=True)

    class Meta:
        model = Product
        fields = ["id", "name", "description", "category", "category_name", "image_url", "price", "stock",
                  "branch", "branch_name"]

    def get_image_url(self, product):
        return product.image.url if product.image else ""


def shop_products():
    return Product.objects.select_related("branch", "category").filter(is_active=True, branch__is_active=True)


@api_view(["GET"])
@permission_classes([CustomerOnly])
def shop_branches(request):
    rows = Branch.objects.filter(is_active=True, products__is_active=True).distinct().order_by("name")
    return Response([{"id": b.id, "name": b.name, "city": b.city, "address": b.address, "phone": b.phone} for b in rows])


@api_view(["GET"])
@permission_classes([CustomerOnly])
def shop_categories(request):
    return Response([{"id": c.id, "name": c.name} for c in Category.objects.order_by("name")])


@api_view(["GET"])
@permission_classes([CustomerOnly])
def shop_catalog(request):
    params = request.query_params
    if not (params.get("branch") or "").isdigit():
        raise ValidationError({"branch": ["Choose a branch."]})
    qs = shop_products().filter(branch_id=int(params["branch"])).order_by("name")
    if (params.get("category") or "").isdigit():
        qs = qs.filter(category_id=int(params["category"]))
    if params.get("search"):
        qs = qs.filter(Q(name__icontains=params["search"]) | Q(description__icontains=params["search"]))
    return Response(ShopProductSerializer(qs, many=True).data)


def cart_summary(customer):
    items = list(customer.cart_items.select_related("product__branch", "product__category"))
    rows, subtotal = [], Decimal("0")
    for item in items:
        p = item.product
        available = p.is_active and p.branch.is_active and p.stock >= item.quantity
        line = item.quantity * p.price
        subtotal += line
        rows.append({"id": item.id, "product": ShopProductSerializer(p).data, "quantity": item.quantity,
                     "line_total": line, "available": available})
    fee = delivery_fee(subtotal)
    branch = items[0].product.branch if items else None
    return {"items": rows, "branch": {"id": branch.id, "name": branch.name} if branch else None,
            "subtotal": subtotal, "delivery_fee": fee, "total": subtotal + fee,
            "free_delivery_from": FREE_DELIVERY_FROM, "count": sum(i.quantity for i in items)}


def read_quantity(value):
    try:
        qty = int(value)
    except (TypeError, ValueError):
        raise ValidationError({"quantity": ["Enter a number."]})
    if qty < 1 or qty > MAX_QTY:
        raise ValidationError({"quantity": [f"Quantity must be 1 to {MAX_QTY}."]})
    return qty


@api_view(["GET", "POST", "DELETE"])
@permission_classes([CustomerOnly])
def cart(request):
    customer = my_customer(request)
    if request.method == "DELETE":
        customer.cart_items.all().delete()
        return Response(cart_summary(customer))
    if request.method == "POST":
        product_id = request.data.get("product")
        product = shop_products().filter(pk=product_id).first() if str(product_id).isdigit() else None
        if product is None:
            raise NotFound("Product not found.")
        qty = read_quantity(request.data.get("quantity", 1))
        other = customer.cart_items.exclude(product__branch_id=product.branch_id).select_related("product__branch").first()
        if other:
            raise ValidationError({"detail": f"Your cart has products from {other.product.branch.name}. "
                                             "One order comes from one branch: empty the cart first."})
        item = CartItem.objects.filter(customer=customer, product=product).first() \
            or CartItem(customer=customer, product=product, quantity=0)
        new_qty = min(item.quantity + qty, MAX_QTY)
        if new_qty > product.stock:
            raise ValidationError({"quantity": [f"Only {product.stock} of {product.name} available."]})
        item.quantity = new_qty
        item.save()
    return Response(cart_summary(customer))


@api_view(["PATCH", "DELETE"])
@permission_classes([CustomerOnly])
def cart_item(request, item_id):
    customer = my_customer(request)
    item = customer.cart_items.select_related("product").filter(pk=item_id).first()
    if item is None:
        raise NotFound("Not in your cart.")
    if request.method == "DELETE":
        item.delete()
    else:
        qty = read_quantity(request.data.get("quantity"))
        if qty > item.product.stock:
            raise ValidationError({"quantity": [f"Only {item.product.stock} available."]})
        item.quantity = qty
        item.save()
    return Response(cart_summary(customer))


def order_data(order, staff=False):
    data = {
        "id": order.id, "number": order.number, "status": order.status, "status_label": order.get_status_display(),
        "branch": order.branch_id, "branch_name": order.branch.name,
        "payment_method": order.payment_method, "payment_method_label": order.get_payment_method_display(),
        "delivery_address": order.delivery_address, "delivery_city": order.delivery_city, "phone": order.phone,
        "note": order.note, "subtotal": order.subtotal, "delivery_fee": order.delivery_fee, "total": order.total,
        "cancel_reason": order.cancel_reason, "created_at": order.created_at, "updated_at": order.updated_at,
        "items": [{"id": i.id, "product": i.product_id, "product_name": i.product_name, "quantity": i.quantity,
                   "unit_price": i.unit_price, "line_total": i.line_total} for i in order.items.all()],
        "payments": [{"id": p.id, "kind": p.kind, "method": p.get_method_display(), "amount": p.amount,
                      "status": p.status, "reference": p.reference, "created_at": p.created_at} for p in order.payments.all()],
    }
    paid = sum(p.amount for p in order.payments.all() if p.kind == Payment.PAYMENT and p.status == Payment.PAID)
    refunded = sum(p.amount for p in order.payments.all() if p.kind == Payment.REFUND)
    data["paid"], data["refunded"] = paid, refunded
    data["payment_status"] = ("refunded" if refunded and refunded >= paid else "paid" if paid >= order.total
                              else "partly paid" if paid else "unpaid")
    if staff:
        c = order.customer.user
        data.update({"customer": order.customer_id, "customer_name": f"{c.first_name} {c.last_name}".strip() or c.username,
                     "customer_username": c.username, "customer_email": c.email,
                     "handled_by": order.handled_by.username if order.handled_by else None,
                     "cost": sum(i.quantity * i.unit_cost for i in order.items.all())})
    return data


def restock_and_refund(request, order, reason):
    for item in order.items.all():
        product = Product.objects.select_for_update().get(pk=item.product_id)
        move_stock(product, item.quantity, StockMovement.ORDER_CANCEL, request.user, f"{order.number} cancelled")
    paid = sum(p.amount for p in order.payments.all() if p.kind == Payment.PAYMENT and p.status == Payment.PAID)
    refunded = sum(p.amount for p in order.payments.all() if p.kind == Payment.REFUND)
    order.payments.filter(kind=Payment.PAYMENT, status=Payment.PENDING).update(status=Payment.FAILED, note="Order cancelled")
    if paid > refunded:
        Payment.objects.create(order=order, kind=Payment.REFUND, method=order.payment_method, amount=paid - refunded,
                               status=Payment.REFUNDED, reference=new_reference(), recorded_by=request.user,
                               note=f"Automatic refund: {reason}"[:255])
    order.status = Order.CANCELLED
    order.cancel_reason = reason[:255]
    order.save()


@api_view(["POST"])
@permission_classes([CustomerOnly])
def checkout(request):
    customer = my_customer(request)
    address = customer.addresses.filter(pk=request.data.get("address")).first() \
        if str(request.data.get("address", "")).isdigit() else None
    if address is None:
        raise ValidationError({"address": ["Choose one of your delivery addresses."]})
    method = request.data.get("payment_method")
    if method not in dict(Order.METHOD_CHOICES):
        raise ValidationError({"payment_method": ["Choose a payment method."]})
    note = str(request.data.get("note") or "")[:255]
    no_html(note)

    with transaction.atomic():
        items = list(customer.cart_items.select_related("product"))
        if not items:
            raise ValidationError({"detail": "Your cart is empty."})
        locked = {p.id: p for p in Product.objects.select_for_update().select_related("branch")
                  .filter(pk__in=[i.product_id for i in items])}
        branch_ids = {p.branch_id for p in locked.values()}
        if len(branch_ids) != 1:
            raise ValidationError({"detail": "One order can only contain products from one branch."})
        subtotal = Decimal("0")
        for item in items:
            p = locked[item.product_id]
            if not (p.is_active and p.branch.is_active):
                raise ValidationError({"detail": f"{p.name} is no longer sold online. Remove it from the cart."})
            if item.quantity < 1 or item.quantity > p.stock:
                raise ValidationError({"detail": f"Only {p.stock} of {p.name} left. Change the quantity."})
            subtotal += item.quantity * p.price
        fee = delivery_fee(subtotal)
        branch = next(iter(locked.values())).branch
        order = Order.objects.create(
            customer=customer, branch=branch, payment_method=method, delivery_address=address.line,
            delivery_city=address.city, phone=address.phone or customer.phone, note=note,
            subtotal=subtotal, delivery_fee=fee, total=subtotal + fee)
        for item in items:
            p = locked[item.product_id]
            OrderItem.objects.create(order=order, product=p, product_name=p.name, quantity=item.quantity,
                                     unit_price=p.price, unit_cost=p.cost_price)
            move_stock(p, -item.quantity, StockMovement.ORDER, request.user, f"{order.number}")
        paid_now = method == Order.CARD_DEMO
        Payment.objects.create(order=order, method=method, amount=order.total, reference=new_reference(),
                               status=Payment.PAID if paid_now else Payment.PENDING,
                               note="Demo card payment (no real card used)" if paid_now else "To be collected")
        customer.cart_items.all().delete()
    log_action(request, "ORDER_PLACED", f"{order.number}: Rs {order.total:,.2f}, {len(items)} products, {method}",
               branch=branch)
    notify(branch_team(branch.id), Notification.ORDER, f"New online order {order.number}",
           f"Rs {order.total:,.0f} from {request.user.username}, {order.delivery_city}", "/orders")
    return Response(order_data(order), status=201)


@api_view(["GET"])
@permission_classes([CustomerOnly])
def my_orders(request):
    orders = (my_customer(request).orders.select_related("branch")
              .prefetch_related("items", "payments").order_by("-created_at"))
    return Response([order_data(o) for o in orders])


@api_view(["GET"])
@permission_classes([CustomerOnly])
def my_order(request, order_id):
    order = my_customer(request).orders.filter(pk=order_id).first()
    if order is None:
        raise NotFound("Order not found.")
    return Response(order_data(order))


@api_view(["POST"])
@permission_classes([CustomerOnly])
def my_order_cancel(request, order_id):
    with transaction.atomic():
        order = my_customer(request).orders.select_for_update().filter(pk=order_id).first()
        if order is None:
            raise NotFound("Order not found.")
        if order.status not in (Order.PENDING, Order.CONFIRMED):
            raise ValidationError({"detail": "This order is already being packed or sent, so it can't be cancelled."})
        restock_and_refund(request, order, "Cancelled by customer")
    log_action(request, "ORDER_CANCELLED", f"{order.number} by customer", branch=order.branch)
    notify(branch_team(order.branch_id), Notification.ORDER, f"{order.number} cancelled by the customer",
           "The items are back in stock.", "/orders")
    return Response(order_data(order))
