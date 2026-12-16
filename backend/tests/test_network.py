"""Игра по сети: хозяин создаёт партию, гость присоединяется, каждый управляет своим героем."""

from fastapi.testclient import TestClient

from app.game.engine import Game
from app.main import Member, Room, app


def receive_until(ws, kind: str, limit: int = 200) -> dict:
    """Пропускает состояния игры, пока не придёт сообщение нужного типа."""
    for _ in range(limit):
        message = ws.receive_json()
        if message["type"] == kind:
            return message
    raise AssertionError(f"не дождались {kind}")


def test_network_game_starts_when_second_player_joins():
    # один TestClient на обе вкладки — как один сервер на хозяйском ноутбуке
    with TestClient(app) as client, client.websocket_connect("/ws") as host:
        host.send_json({"type": "host"})
        assert isinstance(host.receive_json()["urls"], list)
        with client.websocket_connect("/ws") as guest:
            guest.send_json({"type": "join"})
            assert guest.receive_json() == {"type": "joined", "seat": 1}
            assert host.receive_json() == {"type": "joined", "seat": 0}
            for ws in (host, guest):
                state = receive_until(ws, "state")
                assert [p["name"] for p in state["players"]] == ["Иван", "Игорь"]


def test_guest_controls_only_igor():
    room = Room(network=True)
    host, guest = Member(None), Member(None)
    room.add(host, seat=0)
    room.add(guest, seat=1)
    room.game = Game(players=2)
    room.handle(guest, {"type": "dir", "player": 0, "dir": "left"})   # прикидывается Иваном
    assert room.game.players[1].wanted == "left"
    assert room.game.players[0].wanted is None


def test_join_without_host_reports_error():
    with TestClient(app) as client, client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "join"})
        assert ws.receive_json()["type"] == "error"


def test_partner_leaving_ends_network_game():
    with TestClient(app) as client, client.websocket_connect("/ws") as host:
        host.send_json({"type": "host"})
        host.receive_json()
        with client.websocket_connect("/ws") as guest:
            guest.send_json({"type": "join"})
            receive_until(guest, "joined")
            guest.send_json({"type": "quit"})
            assert receive_until(host, "left") == {"type": "left", "name": "Игорь"}


def make_room() -> tuple[Room, Member]:
    room = Room(network=False)
    member = Member(None)
    room.add(member, seat=None)
    room.game = Game(players=1)
    room.game.phase = "playing"
    return room, member


def test_party_waits_in_the_menu_and_resumes_where_it_stopped():
    """Esc уводит в меню: партия замирает на месте. Esc обратно — идёт дальше с того же места и счёта."""
    room, member = make_room()
    room.handle(member, {"type": "menu"})
    room.game.set_direction(0, "down")
    frozen = room.game.phase_time
    for _ in range(30):
        room.tick(1 / 30)
    assert room.game.phase_time == frozen and room.game.players[0].y == 0.0

    room.handle(member, {"type": "return"})
    for _ in range(15):
        room.tick(1 / 30)
    assert room.game.phase_time > frozen and room.game.players[0].y > 0.0


def test_one_player_in_the_menu_freezes_the_network_party_too():
    room = Room(network=True)
    host, guest = Member(None), Member(None)
    room.add(host, seat=0)
    room.add(guest, seat=1)
    room.game = Game(players=2)
    room.game.phase = "playing"
    room.handle(host, {"type": "menu"})
    igor = room.game.players[1]                      # в углу (14,14): свободен только ход влево
    room.game.set_direction(1, "left")
    start, frozen = igor.x, room.game.phase_time
    for _ in range(30):
        room.tick(1 / 30)
    assert room.game.phase_time == frozen and igor.x == start
    room.handle(host, {"type": "return"})
    for _ in range(15):
        room.tick(1 / 30)
    assert igor.x < start
