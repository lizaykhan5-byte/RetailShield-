from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from .models import (Address, Branch, Category, Company, Customer, Product, Profile, PurchaseOrder,
                     PurchaseOrderItem, Sale, StockTransfer, Supplier)
from .validators import no_html, safe_username


class BranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["id", "name", "city", "address", "phone", "is_active"]
        extra_kwargs = {"name": {"validators": [no_html]}, "city": {"validators": [no_html]},
                        "address": {"validators": [no_html]}, "phone": {"validators": [no_html]}}

    def validate_name(self, value):
        others = Branch.objects.filter(name__iexact=value)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("A branch with this name already exists.")
        return value


class ProductSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True, default="")
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ["id", "branch", "branch_name", "category", "category_name", "name", "sku", "description",
                  "image_url", "is_active", "price", "cost_price", "stock"]
        extra_kwargs = {"name": {"validators": [no_html]}, "sku": {"validators": [no_html]},
                        "description": {"validators": [no_html]}}

    def get_image_url(self, product):
        return product.image.url if product.image else ""

    def validate_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value

    def validate_cost_price(self, value):
        if value < 0:
            raise serializers.ValidationError("Cost price cannot be negative.")
        return value


class StockTransferSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    sku = serializers.CharField(source="product.sku", read_only=True)
    from_branch_name = serializers.CharField(source="from_branch.name", read_only=True)
    to_branch_name = serializers.CharField(source="to_branch.name", read_only=True)
    requested_by_name = serializers.CharField(source="requested_by.username", read_only=True)
    handled_by_name = serializers.CharField(source="handled_by.username", read_only=True, default=None)

    class Meta:
        model = StockTransfer
        fields = [
            "id", "product", "product_name", "sku", "from_branch", "from_branch_name",
            "to_branch", "to_branch_name", "quantity", "status", "note",
            "requested_by_name", "handled_by_name", "created_at", "handled_at",
        ]
        read_only_fields = ["from_branch", "status", "requested_by_name", "handled_by_name", "created_at", "handled_at"]
        extra_kwargs = {"note": {"validators": [no_html]}}

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError("Quantity must be at least 1.")
        return value


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = ["id", "name", "phone", "email"]
        extra_kwargs = {"phone": {"validators": [no_html]}}

    def validate_name(self, value):
        return no_html(value)


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    sku = serializers.CharField(source="product.sku", read_only=True)

    class Meta:
        model = PurchaseOrderItem
        fields = ["id", "product", "product_name", "sku", "quantity", "unit_cost"]

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError("Quantity must be at least 1.")
        return value

    def validate_unit_cost(self, value):
        if value < 0:
            raise serializers.ValidationError("Cost cannot be negative.")
        return value


class PurchaseOrderSerializer(serializers.ModelSerializer):
    items = PurchaseOrderItemSerializer(many=True)
    supplier_name = serializers.CharField(source="supplier.name", read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True)
    approved_by_name = serializers.CharField(source="approved_by.username", read_only=True, default=None)
    total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = PurchaseOrder
        fields = [
            "id", "branch", "branch_name", "supplier", "supplier_name", "status", "items", "total",
            "created_by_name", "approved_by_name", "created_at",
        ]
        read_only_fields = ["status", "created_by_name", "approved_by_name", "created_at"]
        extra_kwargs = {"branch": {"required": False}}

    def validate_items(self, items):
        if not items:
            raise serializers.ValidationError("Add at least one item.")
        return items

    def create(self, validated_data):
        items = validated_data.pop("items")
        order = PurchaseOrder.objects.create(**validated_data)
        for item in items:
            PurchaseOrderItem.objects.create(order=order, **item)
        return order


class UserSerializer(serializers.ModelSerializer):
    role = serializers.CharField(source="profile.role", read_only=True)
    branch = serializers.IntegerField(source="profile.branch_id", read_only=True, default=None)
    branch_name = serializers.CharField(source="profile.branch.name", read_only=True, default="All branches")

    class Meta:
        model = User
        fields = ["id", "username", "email", "first_name", "last_name", "is_active", "role", "branch", "branch_name",
                  "last_login"]


class CreateUserSerializer(serializers.Serializer):
    username = serializers.CharField(validators=[safe_username])
    email = serializers.EmailField(required=False, allow_blank=True)
    first_name = serializers.CharField(required=False, allow_blank=True, max_length=150, validators=[no_html])
    last_name = serializers.CharField(required=False, allow_blank=True, max_length=150, validators=[no_html])
    password = serializers.CharField(write_only=True)
    role = serializers.ChoiceField(choices=[Profile.BRANCH_ADMIN, Profile.STAFF])
    branch = serializers.PrimaryKeyRelatedField(queryset=Branch.objects.all(), required=False, allow_null=True)

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("This username is already taken.")
        return value

    def validate_email(self, value):
        return unique_email(value)

    def validate(self, data):
        validate_password(data["password"], User(username=data["username"]))
        return data


class PasswordSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)


def unique_email(value, user=None):
    if not value:
        return value
    others = User.objects.filter(email__iexact=value)
    if user is not None:
        others = others.exclude(pk=user.pk)
    if others.exists():
        raise serializers.ValidationError("This email is already used by another account.")
    return value.lower()


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["first_name", "last_name", "email"]
        extra_kwargs = {"first_name": {"validators": [no_html]}, "last_name": {"validators": [no_html]}}

    def validate_email(self, value):
        return unique_email(value, self.instance)


class SaleSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    product_name = serializers.CharField(source="product.name", read_only=True)
    sku = serializers.CharField(source="product.sku", read_only=True)
    sold_by_name = serializers.CharField(source="sold_by.username", read_only=True)
    total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    profit = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    class Meta:
        model = Sale
        fields = ["id", "branch", "branch_name", "product", "product_name", "sku", "quantity",
                  "unit_price", "unit_cost", "total", "profit", "sold_by_name", "created_at"]
        read_only_fields = ["branch", "unit_price", "unit_cost", "created_at"]

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError("Quantity must be at least 1.")
        if value > 1000:
            raise serializers.ValidationError("Quantity is too large for one sale.")
        return value


class CompanySerializer(serializers.ModelSerializer):
    class Meta:
        model = Company
        fields = ["id", "name", "legal_name", "registration_no", "email", "phone", "address", "website", "created_at"]
        read_only_fields = ["created_at"]
        extra_kwargs = {f: {"validators": [no_html]} for f in
                        ["name", "legal_name", "registration_no", "phone", "address", "website"]}


class CategorySerializer(serializers.ModelSerializer):
    product_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Category
        fields = ["id", "name", "description", "product_count"]
        extra_kwargs = {"name": {"validators": [no_html]}, "description": {"validators": [no_html]}}

    def validate_name(self, value):
        others = Category.objects.filter(name__iexact=value)
        if self.instance:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("A category with this name already exists.")
        return value


class RegisterSerializer(serializers.Serializer):
    username = serializers.CharField(validators=[safe_username])
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    first_name = serializers.CharField(max_length=150, validators=[no_html])
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True, validators=[no_html])
    phone = serializers.RegexField(r"^[0-9+\- ]{7,20}$", required=False, allow_blank=True,
                                   error_messages={"invalid": "Use only numbers, +, - and spaces."})

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("This username is taken.")
        return value

    def validate_email(self, value):
        return unique_email(value)

    def validate(self, data):
        try:
            validate_password(data["password"], User(username=data["username"], email=data["email"]))
        except Exception as e:
            raise serializers.ValidationError({"password": list(getattr(e, "messages", [str(e)]))})
        return data


class AddressSerializer(serializers.ModelSerializer):
    class Meta:
        model = Address
        fields = ["id", "label", "line", "city", "phone", "is_default"]
        extra_kwargs = {f: {"validators": [no_html]} for f in ["label", "line", "city", "phone"]}


class CustomerAdminSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username")
    email = serializers.EmailField(source="user.email")
    first_name = serializers.CharField(source="user.first_name")
    last_name = serializers.CharField(source="user.last_name")
    is_active = serializers.BooleanField(source="user.is_active")
    last_login = serializers.DateTimeField(source="user.last_login")
    addresses = AddressSerializer(many=True, read_only=True)
    orders_count = serializers.SerializerMethodField()
    total_spent = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = ["id", "username", "email", "first_name", "last_name", "phone", "is_active",
                  "last_login", "created_at", "addresses", "orders_count", "total_spent"]
        read_only_fields = fields

    def _orders(self, customer):
        orders = customer.orders.exclude(status="cancelled")
        request = self.context.get("request")
        if request is not None:
            from .permissions import get_profile, is_super_admin
            if not is_super_admin(request.user):
                orders = orders.filter(branch_id=get_profile(request.user).branch_id)
        return orders

    def get_orders_count(self, customer):
        return self._orders(customer).count()

    def get_total_spent(self, customer):
        return sum(o.total for o in self._orders(customer))
