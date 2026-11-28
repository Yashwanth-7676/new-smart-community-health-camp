"""Common API response schemas."""

from pydantic import BaseModel


class MessageResponse(BaseModel):
    """Generic message payload."""

    message: str
