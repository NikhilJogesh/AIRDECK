import csv, sys, json
from pathlib import Path
import numpy as np
import torch
from torch import nn
from sklearn.model_selection import train_test_split
from sklearn.metrics import confusion_matrix, f1_score, ConfusionMatrixDisplay
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import onnxruntime as ort

classes = "PINCH_HOLD FIST OPEN_PALM PEACE_SIGN THUMB_UP WRIST_TWIST NEUTRAL".split()
root = Path(__file__).resolve().parent

def train(path, output=root, target=root.parent/"frontend/public/models/gesture_model.onnx"):
    torch.manual_seed(42)
    with open(path) as f:
        rows = list(csv.DictReader(f))
    x = np.array([[r[f"f{i}"] for i in range(63)] for r in rows], dtype=np.float32)
    y = np.array([classes.index(r["label"]) for r in rows])
    if not np.isfinite(x).all() or min(np.bincount(y.astype(int), minlength=7)) < 10:
        raise ValueError("Require finite features and at least 10 examples per class")
    a,b,c,d = train_test_split(x,y,test_size=.2,stratify=y,random_state=42)
    net = nn.Sequential(nn.Linear(63,128),nn.BatchNorm1d(128),nn.ReLU(),nn.Dropout(.2),
                        nn.Linear(128,64),nn.BatchNorm1d(64),nn.ReLU(),nn.Dropout(.2),nn.Linear(64,7))
    opt = torch.optim.Adam(net.parameters(),lr=.001)
    for epoch in range(50):
        for idx in torch.randperm(len(a)).split(64):
            if len(idx)<2: continue
            opt.zero_grad()
            loss = nn.functional.cross_entropy(net(torch.tensor(a[idx])),torch.tensor(c[idx]))
            loss.backward()
            opt.step()
    logits = net.eval()(torch.tensor(b)).detach().numpy()
    pred = logits.argmax(1)
    mat = confusion_matrix(d,pred,labels=range(7))
    metrics = dict(macro_f1=f1_score(d,pred,average="macro"),per_class_accuracy=dict(zip(classes,mat.diagonal()/mat.sum(1))),confusion_matrix=mat.tolist())
    (output/"metrics.json").write_text(json.dumps(metrics,indent=2))
    fig,ax = plt.subplots(figsize=(10,9))
    ConfusionMatrixDisplay(mat,display_labels=classes).plot(ax=ax,cmap="Greys",xticks_rotation=45,colorbar=False)
    fig.savefig(output/"confusion_matrix.png",bbox_inches="tight")
    target.parent.mkdir(exist_ok=True,parents=True)
    torch.onnx.export(net,torch.tensor(b[:1]),str(target),opset_version=17,input_names=["features"],output_names=["logits"],dynamic_axes={"features":{0:"batch"},"logits":{0:"batch"}})
    result = ort.InferenceSession(str(target),providers=["CPUExecutionProvider"]).run(None,{"features":b})[0]
    np.testing.assert_allclose(result,logits,rtol=1e-4,atol=1e-5)

if __name__=="__main__":
    train(sys.argv[1] if len(sys.argv)>1 else "gestures_dataset.csv")
