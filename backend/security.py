import os
import jwt
import secrets
import hashlib

from datetime import datetime, timedelta, timezone

from pwdlib import PasswordHash

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer

from sqlalchemy.orm import Session

from database import get_db
from models import User


SECRET_KEY = os.environ["SECRET_KEY"]

ALGORITHM = "HS256"

TOKEN_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "60")
)

password_hasher = PasswordHash.recommended()

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl="/api/auth/login"
)


def hash_password(password):
    return password_hasher.hash(password)


def verify_password(password, hashed_password):
    if not hashed_password:
        return False

    return password_hasher.verify(
        password,
        hashed_password
    )


def hash_token(token):
    return hashlib.sha256(
        token.encode()
    ).hexdigest()


def generate_token():
    return secrets.token_urlsafe(32)


def create_access_token(user):
    payload = {
        "sub": str(user.id),
        "version": user.token_version,
        "exp": datetime.now(timezone.utc) + timedelta(
            minutes=TOKEN_MINUTES
        )
    }

    return jwt.encode(
        payload,
        SECRET_KEY,
        algorithm=ALGORITHM
    )


def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
):
    try:
        payload = jwt.decode(
            token,
            SECRET_KEY,
            algorithms=[ALGORITHM]
        )

        user_id = int(payload["sub"])

    except (jwt.PyJWTError, ValueError, KeyError):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session"
        )

    user = db.get(User, user_id)

    if (
        not user
        or not user.is_active
        or payload.get("version") != user.token_version
    ):
        raise HTTPException(
            status_code=401,
            detail="Account or session unavailable"
        )

    return user


def require_admin(
    user: User = Depends(get_current_user)
):
    if user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Administrator access required"
        )

    return user