from __future__ import annotations

import json
import os
import re
import tempfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import numpy as np
import torch
import torch.nn as nn

from config import get_settings
from models.schemas import (
    FoodLogIn,
    HealthReadingIn,
    SleepSessionIn,
    UserContext,
)
from services.clinical_rules import evaluate_clinical_risk

FEATURE_NAMES = [
    "bp_systolic",
    "bp_diastolic",
    "resting_bpm",
    "glucose_mg_dl",
    "spo2",
    "sleep_hours",
    "sleep_efficiency",
    "steps",
    "total_carbs",
    "total_sodium",
    "total_sugar",
    "medication_taken",
]

DEFAULT_MEDIANS = np.array(
    [120.0, 80.0, 72.0, 105.0, 98.0, 7.0, 85.0, 5000.0, 180.0, 1800.0, 35.0, 1.0],
    dtype=np.float32,
)


class PersonalHealthLSTM(nn.Module):
    """Lightweight per-user sequence model predicting next-day overall & metric risks."""

    def __init__(self, input_dim: int = len(FEATURE_NAMES), hidden_dim: int = 32):
        super().__init__()
        self.lstm = nn.LSTM(
            input_size=input_dim,
            hidden_size=hidden_dim,
            num_layers=1,
            batch_first=True,
        )
        self.head = nn.Sequential(
            nn.Linear(hidden_dim, 16),
            nn.ReLU(),
            nn.Linear(16, 4),  # [overall, bp, glucose, heart]
            nn.Sigmoid(),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        out, _ = self.lstm(x)
        last_hidden = out[:, -1, :]
        return self.head(last_hidden)


def _safe_user_key(user_id: str) -> str:
    sanitized = re.sub(r"[^a-zA-Z0-9_-]", "_", user_id)
    if not sanitized:
        raise ValueError("Invalid user_id for model artifact storage")
    return sanitized


def _artifact_paths(user_id: str) -> tuple[Path, Path]:
    base_dir = get_settings().model_dir_path.resolve()
    key = _safe_user_key(user_id)
    pt_path = (base_dir / f"{key}.pt").resolve()
    meta_path = (base_dir / f"{key}.json").resolve()
    for candidate in (pt_path, meta_path):
        if not candidate.is_relative_to(base_dir) or candidate == base_dir:
            raise ValueError("Resolved artifact path escapes MODEL_STORAGE_DIR")
    return pt_path, meta_path


def _parse_date(ts: str) -> str:
    try:
        return datetime.fromisoformat(ts.replace("Z", "+00:00")).date().isoformat()
    except ValueError:
        return ts[:10]


def aggregate_daily_series(
    user: UserContext,
    readings: list[HealthReadingIn],
    sleep_sessions: list[SleepSessionIn],
    food_logs: list[FoodLogIn],
) -> tuple[list[str], np.ndarray, np.ndarray, dict[str, float]]:
    """Aggregate raw readings, sleep, and food into sorted daily feature & risk matrices."""
    by_day_readings: dict[str, list[HealthReadingIn]] = defaultdict(list)
    by_day_sleep: dict[str, list[SleepSessionIn]] = defaultdict(list)
    by_day_food: dict[str, list[FoodLogIn]] = defaultdict(list)

    for r in readings:
        by_day_readings[_parse_date(r.timestamp)].append(r)
    for s in sleep_sessions:
        ts = s.end_time or s.start_time
        if ts:
            by_day_sleep[_parse_date(ts)].append(s)
    for f in food_logs:
        by_day_food[_parse_date(f.timestamp)].append(f)

    all_days = sorted(set(by_day_readings.keys()) | set(by_day_sleep.keys()) | set(by_day_food.keys()))
    if not all_days:
        return [], np.empty((0, len(FEATURE_NAMES)), dtype=np.float32), np.empty((0, 4), dtype=np.float32), {}

    raw_rows = np.full((len(all_days), len(FEATURE_NAMES)), np.nan, dtype=np.float32)
    daily_targets = np.zeros((len(all_days), 4), dtype=np.float32)

    for idx, day in enumerate(all_days):
        day_r = by_day_readings[day]
        day_s = by_day_sleep[day]
        day_f = by_day_food[day]

        if day_r:
            bp_s = [r.bp_systolic for r in day_r if r.bp_systolic is not None]
            bp_d = [r.bp_diastolic for r in day_r if r.bp_diastolic is not None]
            hr = [r.resting_bpm or r.bpm for r in day_r if (r.resting_bpm or r.bpm) is not None]
            gl = [r.glucose_mg_dl for r in day_r if r.glucose_mg_dl is not None]
            sp = [r.spo2 for r in day_r if r.spo2 is not None]
            st = [r.steps for r in day_r if r.steps is not None]
            med = [1.0 if r.medication_taken else 0.0 for r in day_r if r.medication_taken is not None]

            if bp_s:
                raw_rows[idx, 0] = float(np.mean(bp_s))
            if bp_d:
                raw_rows[idx, 1] = float(np.mean(bp_d))
            if hr:
                raw_rows[idx, 2] = float(np.mean(hr))
            if gl:
                raw_rows[idx, 3] = float(np.mean(gl))
            if sp:
                raw_rows[idx, 4] = float(np.mean(sp))
            if st:
                raw_rows[idx, 7] = float(np.max(st))
            if med:
                raw_rows[idx, 11] = float(np.mean(med))

        if day_s:
            raw_rows[idx, 5] = float(sum(s.duration_minutes for s in day_s)) / 60.0
            effs = [s.efficiency_percent for s in day_s if s.efficiency_percent is not None]
            if effs:
                raw_rows[idx, 6] = float(np.mean(effs))

        if day_f:
            raw_rows[idx, 8] = float(sum(f.total_carbs for f in day_f))
            raw_rows[idx, 9] = float(sum(f.total_sodium for f in day_f))
            raw_rows[idx, 10] = float(sum(f.total_sugar for f in day_f))

        ev = evaluate_clinical_risk(user, day_r, day_s, day_f)
        daily_targets[idx] = [
            ev.overall_risk,
            ev.metric_scores.blood_pressure
            if ev.metric_scores.blood_pressure is not None
            else ev.overall_risk,
            ev.metric_scores.glucose
            if ev.metric_scores.glucose is not None
            else ev.overall_risk,
            ev.metric_scores.heart_rate
            if ev.metric_scores.heart_rate is not None
            else ev.overall_risk,
        ]

    # Compute baseline stats from observed values before imputation
    baseline_stats: dict[str, float] = {}
    stat_cols = [
        (0, "bp_systolic"),
        (1, "bp_diastolic"),
        (2, "resting_bpm"),
        (3, "glucose_mg_dl"),
        (5, "sleep_hours"),
        (7, "steps"),
    ]
    for col_idx, name in stat_cols:
        vals = raw_rows[:, col_idx]
        valid = vals[~np.isnan(vals)]
        if len(valid) > 0:
            baseline_stats[f"{name}_mean"] = round(float(np.mean(valid)), 2)
            baseline_stats[f"{name}_std"] = round(float(np.std(valid)), 2)

    # Impute missing values: column median -> fallback population median
    for col_idx in range(len(FEATURE_NAMES)):
        col = raw_rows[:, col_idx]
        nan_mask = np.isnan(col)
        if np.all(nan_mask):
            col[:] = DEFAULT_MEDIANS[col_idx]
        elif np.any(nan_mask):
            col[nan_mask] = float(np.nanmedian(col))

    return all_days, raw_rows, daily_targets, baseline_stats


def train_personal_model(
    user: UserContext,
    readings: list[HealthReadingIn],
    sleep_sessions: list[SleepSessionIn],
    food_logs: list[FoodLogIn],
) -> dict:
    """Train and persist a user-specific LSTM model once >=14 days of history exist."""
    settings = get_settings()
    days, features, targets, baseline_stats = aggregate_daily_series(
        user, readings, sleep_sessions, food_logs
    )
    days_count = len(days)

    if days_count < max(2, settings.min_training_days):
        return {
            "trained": False,
            "days_of_data": days_count,
            "min_required_days": settings.min_training_days,
            "model_path": None,
            "accuracy_score": None,
            "holdout_mae": None,
            "target_source": "baseline_clinical_risk_heuristics",
            "baseline_stats": baseline_stats,
            "message": (
                f"Collected {days_count}/{settings.min_training_days} days. "
                "Using Gemini + clinical rules until 14-day personal baseline is complete."
            ),
        }

    seq_len = min(settings.sequence_window_days, days_count - 1)
    num_seqs = days_count - seq_len
    val_count = max(1, min(3, num_seqs // 4)) if num_seqs >= 3 else 0
    train_prefix_len = days_count - val_count

    # Fit normalization strictly on the training prefix to prevent future window leakage
    train_prefix = features[:train_prefix_len]
    mean = np.mean(train_prefix, axis=0)
    raw_std = np.std(train_prefix, axis=0)
    std = np.where(raw_std < 1e-4, 1.0, raw_std)
    normed = (features - mean) / std

    X_seqs, y_seqs = [], []
    for i in range(num_seqs):
        X_seqs.append(normed[i : i + seq_len])
        y_seqs.append(targets[i + seq_len])

    if val_count > 0:
        X_train = torch.tensor(np.array(X_seqs[:-val_count]), dtype=torch.float32)
        y_train = torch.tensor(np.array(y_seqs[:-val_count]), dtype=torch.float32)
        X_val = torch.tensor(np.array(X_seqs[-val_count:]), dtype=torch.float32)
        y_val = torch.tensor(np.array(y_seqs[-val_count:]), dtype=torch.float32)
    else:
        X_train = torch.tensor(np.array(X_seqs), dtype=torch.float32)
        y_train = torch.tensor(np.array(y_seqs), dtype=torch.float32)
        X_val = None
        y_val = None

    torch.manual_seed(42)
    model = PersonalHealthLSTM(input_dim=len(FEATURE_NAMES))
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    loss_fn = nn.MSELoss()

    model.train()
    for _ in range(80):
        optimizer.zero_grad()
        preds = model(X_train)
        loss = loss_fn(preds, y_train)
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.no_grad():
        if X_val is not None and y_val is not None:
            eval_preds = model(X_val)
            eval_mae = float(torch.mean(torch.abs(eval_preds - y_val)).item())
            holdout_mae: Optional[float] = round(eval_mae, 4)
        else:
            eval_preds = model(X_train)
            eval_mae = float(torch.mean(torch.abs(eval_preds - y_train)).item())
            holdout_mae = None
        accuracy_score = round(max(0.0, min(1.0, 1.0 - eval_mae)), 3)

    pt_path, meta_path = _artifact_paths(user.user_id)
    with tempfile.NamedTemporaryFile(dir=pt_path.parent, delete=False, suffix=".pt.tmp") as tmp_pt:
        tmp_pt_path = Path(tmp_pt.name)
    try:
        torch.save(
            {
                "state_dict": model.state_dict(),
                "mean": mean.tolist(),
                "std": std.tolist(),
                "seq_len": seq_len,
            },
            tmp_pt_path,
        )
        os.replace(tmp_pt_path, pt_path)
    finally:
        if tmp_pt_path.exists():
            tmp_pt_path.unlink(missing_ok=True)

    meta = {
        "user_id": user.user_id,
        "days_of_data": days_count,
        "accuracy_score": accuracy_score,
        "holdout_mae": holdout_mae,
        "val_windows": val_count,
        "target_source": "baseline_clinical_risk_heuristics",
        "baseline_stats": baseline_stats,
        "trained_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    }
    with tempfile.NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=meta_path.parent, delete=False, suffix=".json.tmp"
    ) as tmp_meta:
        tmp_meta.write(json.dumps(meta, indent=2))
        tmp_meta_path = Path(tmp_meta.name)
    try:
        os.replace(tmp_meta_path, meta_path)
    finally:
        if tmp_meta_path.exists():
            tmp_meta_path.unlink(missing_ok=True)

    if holdout_mae is not None:
        message = (
            f"Personal LSTM Digital Twin trained on {days_count} days using baseline clinical risk "
            f"heuristics as training targets (holdout MAE {holdout_mae:.3f} across {val_count} "
            f"validation window(s), accuracy proxy {accuracy_score:.1%})."
        )
    else:
        message = (
            f"Personal LSTM Digital Twin trained on {days_count} days using baseline clinical risk "
            f"heuristics as training targets (in-sample MAE {eval_mae:.3f}, accuracy proxy "
            f"{accuracy_score:.1%}; insufficient windows for holdout split)."
        )

    return {
        "trained": True,
        "days_of_data": days_count,
        "min_required_days": settings.min_training_days,
        "model_path": str(pt_path),
        "accuracy_score": accuracy_score,
        "holdout_mae": holdout_mae,
        "target_source": "baseline_clinical_risk_heuristics",
        "baseline_stats": baseline_stats,
        "message": message,
    }


def load_baseline_stats(user_id: str) -> Optional[dict[str, float]]:
    try:
        _, meta_path = _artifact_paths(user_id)
    except ValueError:
        return None
    if not meta_path.exists():
        return None
    try:
        data = json.loads(meta_path.read_text(encoding="utf-8"))
        return data.get("baseline_stats")
    except (OSError, json.JSONDecodeError):
        return None


def predict_with_personal_model(
    user: UserContext,
    readings: list[HealthReadingIn],
    sleep_sessions: list[SleepSessionIn],
    food_logs: list[FoodLogIn],
) -> Optional[dict]:
    """Run next-day prediction using the user's saved LSTM if available and >=14 days exist."""
    pt_path, meta_path = _artifact_paths(user.user_id)
    if not pt_path.exists():
        return None

    days, features, _, _ = aggregate_daily_series(user, readings, sleep_sessions, food_logs)
    if len(days) < 3:
        return None

    checkpoint = torch.load(pt_path, map_location="cpu", weights_only=True)
    mean = np.array(checkpoint["mean"], dtype=np.float32)
    std = np.array(checkpoint["std"], dtype=np.float32)
    seq_len = int(checkpoint.get("seq_len", 7))

    window = features[-seq_len:]
    if len(window) < seq_len:
        pad = np.repeat(window[:1], seq_len - len(window), axis=0)
        window = np.vstack([pad, window])

    normed = (window - mean) / std
    x_tensor = torch.tensor(normed, dtype=torch.float32).unsqueeze(0)

    model = PersonalHealthLSTM(input_dim=len(FEATURE_NAMES))
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    with torch.no_grad():
        out = model(x_tensor).squeeze(0).numpy()

    baseline_stats = load_baseline_stats(user.user_id)
    return {
        "overall_risk": float(out[0]),
        "bp_risk": float(out[1]),
        "glucose_risk": float(out[2]),
        "heart_risk": float(out[3]),
        "days_of_data": len(days),
        "baseline_stats": baseline_stats,
        "meta_exists": meta_path.exists(),
    }
