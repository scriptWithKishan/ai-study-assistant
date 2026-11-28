from fastapi.testclient import TestClient

from gapfinder.main import app


def test_healthz_returns_ok():
    with TestClient(app) as client:
        response = client.get("/healthz")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ok"
        assert data["service"] == "gapfinder-api"


def test_readyz_returns_ready():
    with TestClient(app) as client:
        response = client.get("/readyz")
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ready"
        assert data["data_dir_ready"] is True
        assert data["chroma_dir_ready"] is True
        assert data["upload_dir_ready"] is True
