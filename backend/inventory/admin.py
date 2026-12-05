from django.contrib import admin
from .models import (Address, AuditLog, Branch, Category, Company, Customer, Product, Profile, PurchaseOrder,
                     PurchaseOrderItem, Sale, StockMovement, StockTransfer, Supplier)


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "city", "created_at")
    search_fields = ("name", "city")


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "sku", "branch", "price", "stock")
    list_filter = ("branch",)
    search_fields = ("name", "sku")


@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "role", "branch")
    list_filter = ("role", "branch")


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("timestamp", "username", "branch", "action", "ip_address", "details")
    list_filter = ("action", "branch")
    search_fields = ("username", "details", "ip_address")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(StockTransfer)
class StockTransferAdmin(admin.ModelAdmin):
    list_display = ("id", "product", "quantity", "from_branch", "to_branch", "status", "requested_by", "created_at")
    list_filter = ("status", "from_branch", "to_branch")


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "phone", "email")
    search_fields = ("name",)


class PurchaseOrderItemInline(admin.TabularInline):
    model = PurchaseOrderItem
    extra = 0


@admin.register(PurchaseOrder)
class PurchaseOrderAdmin(admin.ModelAdmin):
    list_display = ("id", "supplier", "branch", "status", "created_by", "approved_by", "created_at")
    list_filter = ("status", "branch", "supplier")
    inlines = [PurchaseOrderItemInline]


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ("id", "created_at", "branch", "product", "quantity", "unit_price", "sold_by")
    list_filter = ("branch",)
    search_fields = ("product__name", "product__sku")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


admin.site.register(Company)
admin.site.register(Category)


class AddressInline(admin.TabularInline):
    model = Address
    extra = 0


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("user", "phone", "created_at")
    search_fields = ("user__username", "user__email")
    inlines = [AddressInline]


@admin.register(StockMovement)
class StockMovementAdmin(admin.ModelAdmin):
    list_display = ("created_at", "branch", "product", "kind", "change", "balance_after", "user")
    list_filter = ("kind", "branch")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


from .models import Order, OrderItem, Payment


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    can_delete = False
    readonly_fields = ("product", "product_name", "quantity", "unit_price", "unit_cost")


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ("id", "customer", "branch", "status", "payment_method", "total", "created_at")
    list_filter = ("status", "branch", "payment_method")
    inlines = [OrderItemInline]

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Payment)
class PaymentAdmin(admin.ModelAdmin):
    list_display = ("reference", "order", "kind", "method", "amount", "status", "created_at")
    list_filter = ("kind", "status", "method")

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


from .models import Incident, Notification, SecurityTest

admin.site.register(Incident)


@admin.register(SecurityTest)
class SecurityTestAdmin(admin.ModelAdmin):
    list_display = ("created_at", "run_id", "category", "name", "result")
    list_filter = ("result", "category")

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("created_at", "user", "kind", "title", "is_read")
    list_filter = ("kind", "is_read")
