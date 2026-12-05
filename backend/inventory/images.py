import uuid

from rest_framework.exceptions import ValidationError

MAX_BYTES = 2 * 1024 * 1024
SIGNATURES = {
    "jpg": [b"\xff\xd8\xff"],
    "png": [b"\x89PNG\r\n\x1a\n"],
    "webp": [b"RIFF"],
}


def check_image(upload):
    if upload is None:
        raise ValidationError({"image": ["Choose an image file."]})
    if upload.size > MAX_BYTES:
        raise ValidationError({"image": ["The image must be 2 MB or smaller."]})
    head = upload.read(12)
    upload.seek(0)
    for ext, signatures in SIGNATURES.items():
        if any(head.startswith(sig) for sig in signatures):
            if ext == "webp" and head[8:12] != b"WEBP":
                continue
            upload.name = f"{uuid.uuid4().hex}.{ext}"
            return upload
    raise ValidationError({"image": ["Only real JPG, PNG or WEBP images are allowed."]})
