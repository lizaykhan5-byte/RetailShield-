from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Notification


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def notifications(request):
    return Response(bell(request.user))


def bell(user):
    mine = Notification.objects.filter(user=user)
    return {
        "unread": mine.filter(is_read=False).count(),
        "results": [{"id": n.id, "kind": n.kind, "title": n.title, "message": n.message, "link": n.link,
                     "is_read": n.is_read, "created_at": n.created_at} for n in mine[:30]],
    }


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def notifications_read(request):
    mine = Notification.objects.filter(user=request.user, is_read=False)
    if str(request.data.get("id", "")).isdigit():
        mine = mine.filter(pk=int(request.data["id"]))
    mine.update(is_read=True)
    return Response(bell(request.user))
