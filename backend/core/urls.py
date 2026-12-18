from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from inventory.account_views import (change_password, password_reset_confirm, password_reset_request,
                                     update_profile)
from inventory.dashboard_views import dashboard
from inventory.sales_views import SaleViewSet
from inventory.catalog_views import CategoryViewSet, StockMovementViewSet, company
from inventory.customer_views import AddressViewSet, CustomerViewSet, my_activity, my_profile, register
from inventory.orders_views import OrderViewSet, PaymentViewSet
from inventory.shop_views import (cart, cart_item, checkout, my_order, my_order_cancel, my_orders,
                                  shop_branches, shop_catalog, shop_categories)
from inventory.notification_views import notifications, notifications_read
from inventory.reports_views import report, report_list
from inventory.security_views import (IncidentViewSet, SecurityTestViewSet, security_overview, security_self_check,
                                      unblock_ip)
from django.conf import settings
from django.conf.urls.static import static
from inventory.backup_views import backup_now, backup_restore, backup_verify, backups
from inventory.views import (
    AuditLogViewSet, BranchViewSet, ProductViewSet, PurchaseOrderViewSet,
    StockTransferViewSet, SupplierViewSet, UserViewSet, login, logout, me, unlock_account,
)

router = DefaultRouter()
router.register("branches", BranchViewSet, basename="branch")
router.register("products", ProductViewSet, basename="product")
router.register("audit-logs", AuditLogViewSet, basename="auditlog")
router.register("transfers", StockTransferViewSet, basename="transfer")
router.register("suppliers", SupplierViewSet, basename="supplier")
router.register("purchase-orders", PurchaseOrderViewSet, basename="purchaseorder")
router.register("users", UserViewSet, basename="user")
router.register("sales", SaleViewSet, basename="sale")
router.register("categories", CategoryViewSet, basename="category")
router.register("stock-movements", StockMovementViewSet, basename="stockmovement")
router.register("customers", CustomerViewSet, basename="customer")
router.register("my/addresses", AddressViewSet, basename="address")
router.register("orders", OrderViewSet, basename="order")
router.register("payments", PaymentViewSet, basename="payment")
router.register("security/tests", SecurityTestViewSet, basename="securitytest")
router.register("security/incidents", IncidentViewSet, basename="incident")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/login/", login),
    path("api/logout/", logout),
    path("api/me/", me),
    path("api/profile/", update_profile),
    path("api/change-password/", change_password),
    path("api/password-reset/", password_reset_request),
    path("api/password-reset/confirm/", password_reset_confirm),
    path("api/dashboard/", dashboard),
    path("api/unlock/", unlock_account),
    path("api/backups/", backups),
    path("api/backups/create/", backup_now),
    path("api/backups/verify/", backup_verify),
    path("api/backups/restore/", backup_restore),
    path("api/company/", company),
    path("api/register/", register),
    path("api/my/profile/", my_profile),
    path("api/my/activity/", my_activity),
    path("api/shop/branches/", shop_branches),
    path("api/shop/categories/", shop_categories),
    path("api/shop/products/", shop_catalog),
    path("api/cart/", cart),
    path("api/cart/<int:item_id>/", cart_item),
    path("api/checkout/", checkout),
    path("api/my/orders/", my_orders),
    path("api/my/orders/<int:order_id>/", my_order),
    path("api/my/orders/<int:order_id>/cancel/", my_order_cancel),
    path("api/notifications/", notifications),
    path("api/notifications/read/", notifications_read),
    path("api/reports/", report_list),
    path("api/reports/<slug:name>/", report),
    path("api/security/overview/", security_overview),
    path("api/security/self-check/", security_self_check),
    path("api/security/unblock-ip/", unblock_ip),
    path("api/", include(router.urls)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
