from pathlib import Path
import tempfile, csv, numpy as np, soundfile as sf
from ml.train import train
from backend import main
from fastapi.testclient import TestClient
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)
    with open(p/'data.csv','w') as f:
        w=csv.writer(f)
        w.writerow(["label",*[f"f{i}" for i in range(63)]])
        from ml.train import classes
        for label in classes:
            for _ in range(12): w.writerow([label,*np.random.randn(63)])
    train(p/'data.csv',p,p/'model.onnx')
    print("training and parity OK",flush=True)
    sf.write(p/'beat.wav',np.sin(np.arange(44100*5)*.05)*np.exp(-np.arange(44100*5)%22050/3000)*.001,44100)
    client=TestClient(main.app)
    files={"file":("beat.wav",(p/'beat.wav').read_bytes())}
    r=client.post('/api/process-track',files=files)
    assert r.status_code==200,r.text
    assert client.post('/api/process-track',files=files).json()==r.json()
    assert len(r.json()['stems'])==4 and all(client.get(url).is_success for url in r.json()['stems'].values())
    print("separation and cache OK")
