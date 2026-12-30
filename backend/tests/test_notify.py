import base64
import json

import pytest

from forecaster import notify


def market(id, state, kind="stock"):
    return {"id": id, "name": id.title(), "kind": kind, "summary": None if state is None else {"state": state}}


BEFORE = [market("tesla", -1), market("visa", 1), market("nike", 1), market("gold", 0, "commodity"), market("boeing", None)]
AFTER = [market("tesla", 1), market("visa", 1), market("nike", -1), market("gold", -1, "commodity"), market("boeing", 1), market("ford", 1)]


def code(want, ids=()):
    return base64.b64encode(json.dumps({"sub": {"endpoint": "https://push.example/secret", "keys": {}}, "key": "k", "want": want, "ids": list(ids)}).encode()).decode()


def test_only_real_changes_count():
    assert [(c["id"], c["state"]) for c in notify.changes(BEFORE, AFTER)] == [("tesla", 1), ("nike", -1), ("gold", -1)]
    assert notify.changes(AFTER, AFTER) == []
    assert notify.changes([market("nike", 1)], [market("nike", 0)]) == []


def test_each_phone_gets_one_message_about_what_it_asked_for(monkeypatch):
    sent = []
    monkeypatch.setattr(notify, "push", lambda phone, note, page: sent.append(note))
    monkeypatch.setenv("NOTIFY", code("mine", ["tesla", "visa"]))
    monkeypatch.setenv("NOTIFY_2", code("stock")[:40] + "\n" + code("stock")[40:])     # pasted over two lines
    assert notify.send(notify.changes(BEFORE, AFTER), "https://p/")
    assert sent[0]["title"] == "▲ Tesla: new uptrend" and sent[0]["open"] == "tesla"
    assert sent[1]["title"] == "2 trends changed" and sent[1]["body"] == "▲ Now up: Tesla\n▼ Now down: Nike"
    sent.clear()
    assert notify.send([], "https://p/") and not sent


def test_a_failure_is_reported_without_the_phones_address(monkeypatch, capsys):
    def gone(*_):
        e = RuntimeError("https://push.example/secret")
        e.response = type("R", (), {"status_code": 410})()
        raise e
    monkeypatch.setattr(notify, "push", gone)
    monkeypatch.setenv("NOTIFY", code("all"))
    monkeypatch.setenv("NOTIFY_2", "half a code")
    assert not notify.send(None, "https://p/")
    out = capsys.readouterr().out
    assert "turned off" in out and "not a complete code" in out and "secret" not in out


def test_no_page_to_compare_with_sends_nothing(tmp_path, monkeypatch):
    monkeypatch.setattr(notify, "send", lambda *_: pytest.fail("sent"))
    notify.main([str(tmp_path / "none.json"), str(tmp_path / "none.json"), "https://p/"])


def test_push_is_encrypted_and_signed_with_the_code_s_key(monkeypatch):
    import http_ece
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
    phone_key, signer, auth, got = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1()), b"0123456789abcdef", {}
    point = phone_key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)

    class Reply:
        status_code, text, headers = 201, "", {}
    monkeypatch.setattr("requests.post", lambda url, data=None, headers=None, **k: got.update(url=url, data=data, headers=headers) or Reply())
    phone = {"sub": {"endpoint": "https://web.push.apple.com/x", "expirationTime": None, "keys": {"p256dh": b64(point), "auth": b64(auth)}},
             "key": b64(signer.private_numbers().private_value.to_bytes(32, "big"))}
    notify.push(phone, {"title": "▲ Tesla"}, "https://name.github.io/app/")
    assert json.loads(http_ece.decrypt(got["data"], private_key=phone_key, auth_secret=auth, version="aes128gcm")) == {"title": "▲ Tesla"}
    token = {k.lower(): v for k, v in got["headers"].items()}["authorization"].split("t=")[1].split(",")[0]
    claims = json.loads(base64.urlsafe_b64decode(token.split(".")[1] + "=="))
    assert claims["aud"] == "https://web.push.apple.com" and claims["sub"] == "https://name.github.io"


def test_with_no_phone_set_up_the_owner_is_mentioned_on_github(monkeypatch):
    ran = []
    monkeypatch.setattr(notify.subprocess, "run", lambda cmd, **k: ran.append(cmd) or type("R", (), {"stdout": "https://github.com/me/app/issues/7\n"})())
    monkeypatch.setenv("GITHUB_REPOSITORY", "me/app")
    for n in notify.PHONES:
        monkeypatch.delenv(n, raising=False)
    found = notify.changes(BEFORE, AFTER)
    assert notify.send([c for c in found if c["id"] == "gold"], "https://p/") and not ran       # stocks only, unless told otherwise
    assert notify.send([c for c in found if c["id"] != "nike"], "https://p/")
    made, closed = ran
    assert made[made.index("--title") + 1] == "▲ Tesla: new uptrend"
    assert made[-1].startswith("@me ") and "(https://p/#tesla)" in made[-1]
    assert closed == ["gh", "issue", "close", "https://github.com/me/app/issues/7"]
