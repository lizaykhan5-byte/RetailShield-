from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework import mixins, serializers, viewsets

from .audit import log_action
from .models import Product, Sale, StockMovement
from .permissions import get_profile, is_super_admin
from .serializers import SaleSerializer
from .stock import move_stock


class SaleViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
                  viewsets.GenericViewSet):
    serializer_class = SaleSerializer

    def get_queryset(self):
        qs = Sale.objects.select_related("branch", "product", "sold_by")
        try:
            days = min(max(int(self.request.query_params.get("days", 30)), 1), 366)
        except ValueError:
            days = 30
        qs = qs.filter(created_at__gte=timezone.now() - timedelta(days=days))
        search = self.request.query_params.get("search")
        if search:
            qs = qs.filter(Q(product__name__icontains=search) | Q(product__sku__icontains=search))
        if is_super_admin(self.request.user):
            return qs
        return qs.filter(branch_id=get_profile(self.request.user).branch_id)

    def perform_create(self, serializer):
        user = self.request.user
        chosen = serializer.validated_data["product"]
        quantity = serializer.validated_data["quantity"]
        if not is_super_admin(user) and chosen.branch_id != get_profile(user).branch_id:
            log_action(self.request, "SALE_DENIED", f"Tried to sell product id {chosen.id} of another branch")
            raise serializers.ValidationError({"product": ["Product not found in your branch."]})
        with transaction.atomic():
            product = Product.objects.select_for_update().select_related("branch").get(pk=chosen.id)
            if quantity > product.stock:
                raise serializers.ValidationError({"quantity": [f"Only {product.stock} in stock."]})
            sale = serializer.save(branch=product.branch, unit_price=product.price,
                                   unit_cost=product.cost_price, sold_by=user)
            move_stock(product, -quantity, StockMovement.SALE, user, f"Sale #{sale.id}")
        log_action(self.request, "SALE_CREATE",
                   f"{quantity} x {product.name} = Rs {sale.total:,.2f} ({product.stock} left)",
                   branch=product.branch)
