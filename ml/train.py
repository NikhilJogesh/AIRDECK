import csv, sys, json
from pathlib import Path
import numpy as np
import torch
from torch import nn
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC
from sklearn.metrics import classification_report
from skl2onnx import to_onnx
import time, io
from sklearn.metrics import confusion_matrix, f1_score, ConfusionMatrixDisplay
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import onnxruntime as ort

classes = "PINCH_HOLD FIST OPEN_PALM PEACE_SIGN THUMB_UP WRIST_TWIST NEUTRAL".split()
root = Path(__file__).resolve().parent


def partition(rows):
    if any(not r.get("session", "").strip() for r in rows):
        raise ValueError("Session identifiers required. Recollect legacy rows.")
    sessions = {}
    for r in rows:
        sessions.setdefault((r.get("participant", ""), r["session"]), set()).add(
            r["label"]
        )
    if len(sessions) < 3 or any(labels != set(classes) for labels in sessions.values()):
        raise ValueError(
            "Record all seven poses in each of at least three independent sessions"
        )
    participants = {p for p, _ in sessions}
    multi = len(participants) >= 3 and "" not in participants
    keys = [
        r["participant"] if multi else (r.get("participant", ""), r["session"])
        for r in rows
    ]
    groups = sorted(set(keys))
    np.random.default_rng(42).shuffle(groups)
    n = max(1, round(len(groups) * 0.2))
    parts = [groups[2 * n :], groups[:n], groups[n : 2 * n]]
    return [[i for i, k in enumerate(keys) if k in part] for part in parts], dict(
        group="participant" if multi else "session",
        train=parts[0],
        validation=parts[1],
        test=parts[2],
    )


def heuristic(row):
    p = row.reshape(21, 3)

    def dist(i):
        return np.linalg.norm(p[i])

    i, m, r, l = [dist(j) > dist(j - 2) * 1.18 for j in (8, 12, 16, 20)]
    if np.linalg.norm(p[4] - p[8]) < 0.32:
        return 0
    if not any((i, m, r, l)):
        return 4 if p[4, 1] < p[5, 1] - 0.28 and dist(4) > 1.05 else 1
    if i and m and not r and not l:
        return 3
    if all((i, m, r, l)):
        return 5 if abs(p[9, 0]) > 0.42 else 2
    return 6


def train(
    path, output=root, target=root.parent / "frontend/public/models/gesture_model.onnx"
):
    torch.manual_seed(42)
    with open(path) as f:
        rows = list(csv.DictReader(f))
    x = np.array([[r[f"f{i}"] for i in range(63)] for r in rows], dtype=np.float32)
    y = np.array([classes.index(r["label"]) for r in rows])
    if not np.isfinite(x).all() or min(np.bincount(y.astype(int), minlength=7)) < 10:
        raise ValueError("Require finite features and at least 10 examples per class")
    (tr, val, te), split = partition(rows)
    a, b, c, d = x[tr], x[te], y[tr], y[te]
    net = nn.Sequential(
        nn.Linear(63, 128),
        nn.BatchNorm1d(128),
        nn.ReLU(),
        nn.Dropout(0.2),
        nn.Linear(128, 64),
        nn.BatchNorm1d(64),
        nn.ReLU(),
        nn.Dropout(0.2),
        nn.Linear(64, 7),
    )
    opt = torch.optim.Adam(net.parameters(), lr=0.001)
    for epoch in range(50):
        for idx in torch.randperm(len(a)).split(64):
            if len(idx) < 2:
                continue
            opt.zero_grad()
            loss = nn.functional.cross_entropy(
                net(torch.tensor(a[idx])), torch.tensor(c[idx])
            )
            loss.backward()
            opt.step()
    net.eval()
    models = {
        "forest": RandomForestClassifier(n_estimators=100, random_state=42),
        "svm": SVC(probability=True, random_state=42),
    }
    for model in models.values():
        model.fit(a, c)

    def scores(name, data):
        if name == "heuristic":
            return np.eye(7)[[heuristic(r) for r in data]]
        if name == "mlp":
            return net(torch.tensor(data)).detach().numpy()
        return models[name].predict_proba(data)

    comparison = {
        name: float(f1_score(y[val], scores(name, x[val]).argmax(1), average="macro"))
        for name in ["mlp", *models, "heuristic"]
    }
    winner = max(["mlp", *models], key=comparison.get)
    logits = scores(winner, b)
    pred = logits.argmax(1)
    mat = confusion_matrix(d, pred, labels=range(7))
    if winner == "mlp":
        buf = io.BytesIO()
        torch.onnx.export(
            net,
            torch.tensor(b[:1]),
            buf,
            opset_version=17,
            input_names=["features"],
            output_names=["logits"],
            dynamic_axes={"features": {0: "batch"}, "logits": {0: "batch"}},
        )
        data = buf.getvalue()
    else:
        data = to_onnx(
            models[winner], a[:1], target_opset=17, options={"zipmap": False}
        ).SerializeToString()
    session = ort.InferenceSession(data, providers=["CPUExecutionProvider"])

    def run(batch):
        return session.run(None, {session.get_inputs()[0].name: batch})[-1]

    np.testing.assert_allclose(run(b), logits, rtol=1e-3, atol=1e-4)
    times = []
    for i in range(100):
        start = time.perf_counter()
        run(b[:1])
        times.append((time.perf_counter() - start) * 1000)
    metrics = dict(
        samples=len(rows),
        split=split,
        validation_macro_f1=comparison,
        selected=winner,
        onnx_bytes=len(data),
        cpu_p95_ms=float(np.percentile(times, 95)),
        macro_f1=f1_score(d, pred, average="macro"),
        per_class_accuracy=dict(zip(classes, mat.diagonal() / mat.sum(1))),
        confusion_matrix=mat.tolist(),
        report=classification_report(
            d, pred, target_names=classes, output_dict=True, zero_division=0
        ),
    )
    output.mkdir(exist_ok=True, parents=True)
    (output / "metrics.json").write_text(json.dumps(metrics, indent=2))
    fig, ax = plt.subplots(figsize=(10, 9))
    ConfusionMatrixDisplay(mat, display_labels=classes).plot(
        ax=ax, cmap="Greys", xticks_rotation=45, colorbar=False
    )
    fig.savefig(output / "confusion_matrix.png", bbox_inches="tight")
    plt.close(fig)
    target.parent.mkdir(exist_ok=True, parents=True)
    tmp = target.with_suffix(".tmp")
    tmp.write_bytes(data)
    tmp.replace(target)
    print(winner, metrics["macro_f1"], split)


if __name__ == "__main__":
    train(sys.argv[1] if len(sys.argv) > 1 else "gestures_dataset.csv")
