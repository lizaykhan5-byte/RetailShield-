from django.conf import settings
from django.db import models
from django.utils import timezone


class Company(models.Model):
    name = models.CharField(max_length=150)
    legal_name = models.CharField(max_length=200, blank=True)
    registration_no = models.CharField(max_length=50, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=30, blank=True)
    address = models.CharField(max_length=255, blank=True)
    website = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name_plural = "companies"

    def __str__(self):
        return self.name


class Branch(models.Model):
    company = models.ForeignKey(Company, on_delete=models.PROTECT, null=True, blank=True, related_name="branches")
    name = models.CharField(max_length=100, unique=True)
    city = models.CharField(max_length=100)
    address = models.CharField(max_length=255, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.name} ({self.city})"


class Profile(models.Model):
    SUPER_ADMIN = "super_admin"
    BRANCH_ADMIN = "branch_admin"
    STAFF = "staff"
    CUSTOMER = "customer"
    ROLE_CHOICES = [
        (SUPER_ADMIN, "Super Admin"),
        (BRANCH_ADMIN, "Branch Admin"),
        (STAFF, "Staff"),
        (CUSTOMER, "Customer"),
    ]

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile")
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=STAFF)
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, null=True, blank=True, related_name="users")

    def __str__(self):
        return f"{self.user.username} - {self.get_role_display()}"


class Category(models.Model):
    name = models.CharField(max_length=80, unique=True)
    description = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["name"]
        verbose_name_plural = "categories"

    def __str__(self):
        return self.name


class Product(models.Model):
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="products")
    category = models.ForeignKey(Category, on_delete=models.SET_NULL, null=True, blank=True,
                                 related_name="products")
    name = models.CharField(max_length=150)
    sku = models.CharField(max_length=50)
    description = models.TextField(blank=True)
    image = models.FileField(upload_to="products/", blank=True)
    is_active = models.BooleanField(default=True)
    price = models.DecimalField(max_digits=10, decimal_places=2)
    cost_price = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    stock = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("branch", "sku")

    def __str__(self):
        return f"{self.name} [{self.branch.name}]"


class AuditLog(models.Model):
    timestamp = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    username = models.CharField(max_length=150)
    branch = models.ForeignKey(Branch, on_delete=models.SET_NULL, null=True, blank=True)
    action = models.CharField(max_length=50)
    details = models.TextField(blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-timestamp"]

    def save(self, *args, **kwargs):
        if self.pk:
            raise PermissionError("Audit logs are read-only.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise PermissionError("Audit logs cannot be deleted.")

    def __str__(self):
        return f"{self.timestamp:%Y-%m-%d %H:%M} {self.username} {self.action}"


class StockTransfer(models.Model):
    PENDING = "pending"
    RECEIVED = "received"
    REJECTED = "rejected"
    STATUS_CHOICES = [(PENDING, "Pending"), (RECEIVED, "Received"), (REJECTED, "Rejected")]

    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="transfers_out")
    from_branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="transfers_sent")
    to_branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="transfers_received")
    quantity = models.PositiveIntegerField()
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING)
    note = models.CharField(max_length=255, blank=True)
    requested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="transfers_requested")
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="transfers_handled")
    created_at = models.DateTimeField(auto_now_add=True)
    handled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.quantity} x {self.product.name}: {self.from_branch.name} -> {self.to_branch.name} ({self.status})"


class Supplier(models.Model):
    name = models.CharField(max_length=150, unique=True)
    phone = models.CharField(max_length=30, blank=True)
    email = models.EmailField(blank=True)

    def __str__(self):
        return self.name


class PurchaseOrder(models.Model):
    DRAFT = "draft"
    APPROVED = "approved"
    RECEIVED = "received"
    CANCELLED = "cancelled"
    STATUS_CHOICES = [(DRAFT, "Draft"), (APPROVED, "Approved"), (RECEIVED, "Received"), (CANCELLED, "Cancelled")]

    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="purchase_orders")
    supplier = models.ForeignKey(Supplier, on_delete=models.PROTECT, related_name="purchase_orders")
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=DRAFT)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="pos_created")
    approved_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True, related_name="pos_approved")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def total(self):
        return sum(item.quantity * item.unit_cost for item in self.items.all())

    def __str__(self):
        return f"PO-{self.id} {self.supplier.name} [{self.branch.name}] {self.status}"


class PurchaseOrderItem(models.Model):
    order = models.ForeignKey(PurchaseOrder, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField()
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)

    def __str__(self):
        return f"{self.quantity} x {self.product.name}"


class Sale(models.Model):
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="sales")
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="sales")
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)
    sold_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="sales")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def total(self):
        return self.quantity * self.unit_price

    @property
    def profit(self):
        return self.quantity * (self.unit_price - self.unit_cost)

    def __str__(self):
        return f"{self.quantity} x {self.product.name} [{self.branch.name}]"


class Customer(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="customer")
    phone = models.CharField(max_length=30, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.user.username


class Address(models.Model):
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="addresses")
    label = models.CharField(max_length=40, default="Home")
    line = models.CharField(max_length=255)
    city = models.CharField(max_length=80)
    phone = models.CharField(max_length=30, blank=True)
    is_default = models.BooleanField(default=False)

    class Meta:
        ordering = ["-is_default", "id"]

    def __str__(self):
        return f"{self.label}: {self.line}, {self.city}"


class StockMovement(models.Model):
    OPENING, ADJUSTMENT, SALE, TRANSFER_IN, TRANSFER_OUT, PURCHASE = (
        "opening", "adjustment", "sale", "transfer_in", "transfer_out", "purchase")
    ORDER, ORDER_CANCEL = "order", "order_cancel"
    KIND_CHOICES = [(OPENING, "Opening stock"), (ADJUSTMENT, "Adjustment"), (SALE, "Sale"),
                    (TRANSFER_IN, "Transfer in"), (TRANSFER_OUT, "Transfer out"), (PURCHASE, "Purchase received"),
                    (ORDER, "Online order"), (ORDER_CANCEL, "Order cancelled")]

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="movements")
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="stock_movements")
    kind = models.CharField(max_length=20, choices=KIND_CHOICES)
    change = models.IntegerField()
    balance_after = models.PositiveIntegerField()
    note = models.CharField(max_length=255, blank=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.product} {self.change:+d} ({self.kind})"


class CartItem(models.Model):
    customer = models.ForeignKey(Customer, on_delete=models.CASCADE, related_name="cart_items")
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="+")
    quantity = models.PositiveIntegerField(default=1)
    added_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("customer", "product")
        ordering = ["added_at"]


class Order(models.Model):
    PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED, CANCELLED = (
        "pending", "confirmed", "packed", "shipped", "delivered", "cancelled")
    STATUS_CHOICES = [(PENDING, "Pending"), (CONFIRMED, "Confirmed"), (PACKED, "Packed"),
                      (SHIPPED, "Shipped"), (DELIVERED, "Delivered"), (CANCELLED, "Cancelled")]
    FLOW = [PENDING, CONFIRMED, PACKED, SHIPPED, DELIVERED]
    COD, CARD_DEMO, BANK = "cod", "card_demo", "bank_transfer"
    METHOD_CHOICES = [(COD, "Cash on delivery"), (CARD_DEMO, "Card (demo, no real card)"), (BANK, "Bank transfer")]

    customer = models.ForeignKey(Customer, on_delete=models.PROTECT, related_name="orders")
    branch = models.ForeignKey(Branch, on_delete=models.PROTECT, related_name="orders")
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default=PENDING)
    payment_method = models.CharField(max_length=15, choices=METHOD_CHOICES, default=COD)
    delivery_address = models.CharField(max_length=255)
    delivery_city = models.CharField(max_length=80)
    phone = models.CharField(max_length=30, blank=True)
    note = models.CharField(max_length=255, blank=True)
    subtotal = models.DecimalField(max_digits=12, decimal_places=2)
    delivery_fee = models.DecimalField(max_digits=10, decimal_places=2, default=0)
    total = models.DecimalField(max_digits=12, decimal_places=2)
    cancel_reason = models.CharField(max_length=255, blank=True)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                   related_name="orders_handled")
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def number(self):
        return f"ORD-{self.id:05d}"

    def __str__(self):
        return f"{self.number} {self.customer} [{self.branch.name}] {self.status}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(Product, on_delete=models.PROTECT, related_name="order_items")
    product_name = models.CharField(max_length=150)
    quantity = models.PositiveIntegerField()
    unit_price = models.DecimalField(max_digits=10, decimal_places=2)
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)

    @property
    def line_total(self):
        return self.quantity * self.unit_price


class Payment(models.Model):
    PAYMENT, REFUND = "payment", "refund"
    KIND_CHOICES = [(PAYMENT, "Payment"), (REFUND, "Refund")]
    PENDING, PAID, FAILED, REFUNDED = "pending", "paid", "failed", "refunded"
    STATUS_CHOICES = [(PENDING, "Pending"), (PAID, "Paid"), (FAILED, "Failed"), (REFUNDED, "Refunded")]

    order = models.ForeignKey(Order, on_delete=models.PROTECT, related_name="payments")
    kind = models.CharField(max_length=10, choices=KIND_CHOICES, default=PAYMENT)
    method = models.CharField(max_length=15, choices=Order.METHOD_CHOICES)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default=PENDING)
    reference = models.CharField(max_length=40, unique=True)
    note = models.CharField(max_length=255, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.reference} {self.kind} {self.amount} {self.status}"


class Notification(models.Model):
    ORDER, STOCK, TRANSFER, BACKUP, SECURITY, ACCOUNT = "order", "stock", "transfer", "backup", "security", "account"
    KIND_CHOICES = [(ORDER, "Order"), (STOCK, "Low stock"), (TRANSFER, "Transfer"), (BACKUP, "Backup"),
                    (SECURITY, "Security"), (ACCOUNT, "Account")]
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    title = models.CharField(max_length=120)
    message = models.CharField(max_length=255, blank=True)
    link = models.CharField(max_length=80, blank=True)
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at", "-id"]


class SecurityTest(models.Model):
    PASSED, FAILED, WARNING = "passed", "failed", "warning"
    RESULT_CHOICES = [(PASSED, "Passed (protected)"), (FAILED, "Failed (vulnerable)"), (WARNING, "Warning")]
    CATEGORY_CHOICES = [("config", "Configuration"), ("auth", "Login / passwords"), ("access", "Access control"),
                        ("injection", "SQL injection"), ("xss", "XSS"), ("data", "Data & backups"), ("other", "Other")]
    run_id = models.CharField(max_length=20, db_index=True)
    target = models.CharField(max_length=120, default="RetailShield (this server)")
    category = models.CharField(max_length=12, choices=CATEGORY_CHOICES, default="other")
    name = models.CharField(max_length=150)
    result = models.CharField(max_length=8, choices=RESULT_CHOICES)
    evidence = models.TextField(blank=True)
    source = models.CharField(max_length=20, default="self-check")
    tested_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at", "id"]


class Incident(models.Model):
    LOW, MEDIUM, HIGH, CRITICAL = "low", "medium", "high", "critical"
    SEVERITY_CHOICES = [(LOW, "Low"), (MEDIUM, "Medium"), (HIGH, "High"), (CRITICAL, "Critical")]
    OPEN, INVESTIGATING, RESOLVED = "open", "investigating", "resolved"
    STATUS_CHOICES = [(OPEN, "Open"), (INVESTIGATING, "Investigating"), (RESOLVED, "Resolved")]
    title = models.CharField(max_length=150)
    severity = models.CharField(max_length=10, choices=SEVERITY_CHOICES, default=MEDIUM)
    status = models.CharField(max_length=15, choices=STATUS_CHOICES, default=OPEN)
    branch = models.ForeignKey(Branch, on_delete=models.SET_NULL, null=True, blank=True)
    description = models.TextField()
    action_taken = models.TextField(blank=True)
    reported_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name="+")
    created_at = models.DateTimeField(default=timezone.now)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
