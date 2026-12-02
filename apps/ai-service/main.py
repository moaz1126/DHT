import math
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

from config import get_settings
from routes import insights, nutrition, predictions, ramadan, training

app = FastAPI(
    title="DHT AI Service",
    description="Gemini-powered prediction and personalized LSTM engine for Digital Health Twin",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _sanitize_for_json(obj: Any) -> Any:
    if isinstance(obj, float):
        return str(obj) if not math.isfinite(obj) else obj
    if isinstance(obj, dict):
        return {k: _sanitize_for_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_sanitize_for_json(item) for item in obj]
    return obj


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request, exc: RequestValidationError
) -> JSONResponse:
    safe_errors = _sanitize_for_json(jsonable_encoder(_sanitize_for_json(exc.errors())))
    return JSONResponse(
        status_code=422,
        content={"detail": safe_errors},
    )


@app.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": "dht-ai-service",
        "version": "0.1.0",
        "gemini_configured": bool(
            settings.gemini_api_key and settings.gemini_api_key != "your_gemini_api_key"
        ),
        "gemini_flash_model": settings.gemini_flash_model,
        "gemini_pro_model": settings.gemini_pro_model,
    }


app.include_router(predictions.router, prefix="/predictions", tags=["predictions"])
app.include_router(training.router, prefix="/training", tags=["training"])
app.include_router(insights.router, prefix="/insights", tags=["insights"])
app.include_router(ramadan.router, prefix="/ramadan", tags=["ramadan"])
app.include_router(nutrition.router, prefix="/nutrition", tags=["nutrition"])


if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=get_settings().port, reload=True)
