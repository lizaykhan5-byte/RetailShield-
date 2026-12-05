import re

from rest_framework import serializers


def no_html(value):
    if value and re.search(r"[<>]", value):
        raise serializers.ValidationError("The characters < and > are not allowed.")
    return value


def safe_username(value):
    if not re.fullmatch(r"[A-Za-z0-9._-]{3,30}", value or ""):
        raise serializers.ValidationError("Use 3-30 letters, numbers, dot, dash or underscore.")
    return value


