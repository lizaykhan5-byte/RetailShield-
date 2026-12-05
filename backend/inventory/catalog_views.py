from django.db.models import Count, Q
from rest_framework import viewsets
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from .audit import log_action
from .models import Category, Company, StockMovement
from .permissions import get_profile, is_super_admin
from .serializers import CategorySerializer, CompanySerializer


@api_view(["GET", "PATCH"])
def company(request):
    item = Company.objects.first() or Company.objects.create(name="RetailShield AI")
    if request.method == "PATCH":
        if not is_super_admin(request.user):
            raise PermissionDenied("Only Super Admin can change the company profile.")
        serializer = CompanySerializer(item, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_action(request, "COMPANY_UPDATE", ", ".join(sorted(serializer.validated_data)))
    return Response(CompanySerializer(item).data)


class CategoryViewSet(viewsets.ModelViewSet):
    serializer_class = CategorySerializer

    def get_queryset(self):
        profile = get_profile(self.request.user)
        count = Count("products") if profile.role == "super_admin" else \
            Count("products", filter=Q(products__branch_id=profile.branch_id))
        return Category.objects.annotate(product_count=count).order_by("name")

    def check_permissions(self, request):
        super().check_permissions(request)
        if request.method not in ("GET", "HEAD", "OPTIONS") and not is_super_admin(request.user):
            raise PermissionDenied("Only Super Admin can manage categories.")

    def perform_create(self, serializer):
        category = serializer.save()
        log_action(self.request, "CATEGORY_CREATE", category.name)

    def perform_update(self, serializer):
        category = serializer.save()
        log_action(self.request, "CATEGORY_UPDATE", category.name)

    def perform_destroy(self, instance):
        log_action(self.request, "CATEGORY_DELETE", f"{instance.name} ({instance.products.count()} products uncategorised)")
        instance.delete()


class StockMovementViewSet(viewsets.ReadOnlyModelViewSet):

    def get_queryset(self):
        qs = StockMovement.objects.select_related("product", "branch", "user")
        params = self.request.query_params
        if params.get("kind"):
            qs = qs.filter(kind=params["kind"])
        if params.get("search"):
            qs = qs.filter(Q(product__name__icontains=params["search"]) | Q(product__sku__icontains=params["search"]))
        if is_super_admin(self.request.user):
            if (params.get("branch") or "").isdigit():
                qs = qs.filter(branch_id=int(params["branch"]))
            return qs
        return qs.filter(branch_id=get_profile(self.request.user).branch_id)

    def list(self, request, *args, **kwargs):
        rows = self.get_queryset()[:500]
        return Response([self.row(m) for m in rows])

    def retrieve(self, request, *args, **kwargs):
        return Response(self.row(self.get_object()))

    @staticmethod
    def row(m):
        return {"id": m.id, "created_at": m.created_at, "product": m.product_id, "product_name": m.product.name,
                "sku": m.product.sku, "branch_name": m.branch.name, "kind": m.kind, "kind_label": m.get_kind_display(),
                "change": m.change, "balance_after": m.balance_after, "note": m.note,
                "user": m.user.username if m.user else "system"}
