import re
from fastapi import APIRouter, Depends, HTTPException, Request

from backend.database import (
    User,
    delete_user_appearance_settings,
    get_user_appearance_settings,
    save_user_appearance_settings,
)
from backend.dependencies import get_current_user
from backend.models import AppearanceSettingsUpdateRequest
from backend.security import verify_csrf

router = APIRouter(prefix="/api/appearance", tags=["Appearance"])

HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
VALID_MODES = {"dark", "light", "system"}
VALID_BG = {"none", "gradient", "pattern", "spider", "particles"}
VALID_FONT_SIZES = {"sm", "md", "lg", "xl"}
VALID_DENSITIES = {"compact", "comfortable", "spacious"}
VALID_RADII = {"sharp", "medium", "round", "pill"}
VALID_BUBBLES = {"bubbles", "flat", "outlined"}
VALID_FONTS = {"system", "sans", "serif", "rounded", "mono"}
VALID_AVATARS = {"spider", "orb", "waveform", "ring", "blob", "robot", "cat", "bear", "cloud", "planet"}
VALID_VOICE_BG = {"theme", "gradient", "solid", "particles", "blur"}
VALID_VOICE_ACCENT_MODE = {"follow", "per-voice", "custom"}


def _sanitize_settings(raw: dict) -> dict:
    clean = {}
    if raw.get("theme"):
        clean["theme"] = str(raw["theme"]).strip()[:60]
    if raw.get("mode") in VALID_MODES:
        clean["mode"] = raw["mode"]
    if raw.get("accent"):
        clean["accent"] = str(raw["accent"]).strip()[:40]
    if raw.get("customAccent") is not None:
        ca = str(raw["customAccent"]).strip()
        if not HEX_RE.match(ca):
            raise HTTPException(status_code=400, detail="customAccent must be a 6-digit hex color like #22c55e.")
        clean["customAccent"] = ca.lower()
    if raw.get("plainMode") is not None:
        clean["plainMode"] = bool(raw["plainMode"])
    if raw.get("backgroundStyle") in VALID_BG:
        clean["backgroundStyle"] = raw["backgroundStyle"]
    if raw.get("backgroundIntensity") is not None:
        clean["backgroundIntensity"] = max(0, min(100, int(raw["backgroundIntensity"])))
    if raw.get("fontSize") in VALID_FONT_SIZES:
        clean["fontSize"] = raw["fontSize"]
    if raw.get("density") in VALID_DENSITIES:
        clean["density"] = raw["density"]
    if raw.get("radius") in VALID_RADII:
        clean["radius"] = raw["radius"]
    if raw.get("bubbleStyle") in VALID_BUBBLES:
        clean["bubbleStyle"] = raw["bubbleStyle"]
    if raw.get("fontFamily") in VALID_FONTS:
        clean["fontFamily"] = raw["fontFamily"]
    if raw.get("voiceAvatar") in VALID_AVATARS:
        clean["voiceAvatar"] = raw["voiceAvatar"]
    if raw.get("voiceBg") in VALID_VOICE_BG:
        clean["voiceBg"] = raw["voiceBg"]
    if raw.get("voiceAccentMode") in VALID_VOICE_ACCENT_MODE:
        clean["voiceAccentMode"] = raw["voiceAccentMode"]
    if raw.get("voiceCustomAccent") is not None:
        vca = str(raw["voiceCustomAccent"]).strip()
        if not HEX_RE.match(vca):
            raise HTTPException(status_code=400, detail="voiceCustomAccent must be a 6-digit hex color like #22c55e.")
        clean["voiceCustomAccent"] = vca.lower()
    if raw.get("voiceAvatarManual") is not None:
        clean["voiceAvatarManual"] = bool(raw["voiceAvatarManual"])
    return clean


@router.get("/settings")
async def get_appearance_settings(current_user: User = Depends(get_current_user)):
    """Returns the logged-in user's saved appearance settings (strictly scoped to server session user)."""
    return get_user_appearance_settings(current_user.id)


@router.put("/settings")
async def update_appearance_settings(
    req: AppearanceSettingsUpdateRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """Persists validated appearance preferences for the authenticated user."""
    verify_csrf(request)
    updates = _sanitize_settings(req.model_dump(exclude_none=True))
    existing = get_user_appearance_settings(current_user.id).get("settings", {})
    merged = {**existing, **updates}
    saved = save_user_appearance_settings(current_user.id, merged)
    return {"success": True, **saved}


@router.delete("/settings")
async def reset_appearance_settings(
    request: Request,
    current_user: User = Depends(get_current_user),
):
    """Deletes saved appearance preferences for the authenticated user (reverts to default Spider Green)."""
    verify_csrf(request)
    delete_user_appearance_settings(current_user.id)
    return {"success": True, "exists": False, "settings": {}}
