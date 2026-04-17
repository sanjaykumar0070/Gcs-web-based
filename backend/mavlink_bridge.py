import json
import math
import os
import queue
import sys
import threading
import time
from typing import Dict, Any

try:
    from pymavlink import mavutil
except ImportError:
    mavutil = None

CONFIG_PATH = sys.argv[1] if len(sys.argv) > 1 else None
CONFIG = {}
if CONFIG_PATH and os.path.exists(CONFIG_PATH):
    with open(CONFIG_PATH, 'r', encoding='utf-8') as f:
        CONFIG = json.load(f)

MAVLINK_UDP = CONFIG.get('mavlinkUdp', 'udpin:0.0.0.0:14550')

out_queue: "queue.Queue[Dict[str, Any]]" = queue.Queue()
command_queue: "queue.Queue[Dict[str, Any]]" = queue.Queue()
vehicles: Dict[int, Dict[str, Any]] = {}


def emit(msg_type: str, payload: Dict[str, Any]):
    out_queue.put({"type": msg_type, "payload": payload})


def flusher():
    while True:
        item = out_queue.get()
        print(json.dumps(item), flush=True)


def safe_float(v, digits=6):
    try:
        if v is None:
            return None
        if isinstance(v, float) and math.isnan(v):
            return None
        return round(float(v), digits)
    except Exception:
        return None


def ensure_vehicle(system_id: int) -> Dict[str, Any]:
    if system_id not in vehicles:
        vehicles[system_id] = {
            "systemId": system_id,
            "source": MAVLINK_UDP,
            "position": None,
            "home": None,
            "battery": None,
            "batteryVoltage": None,
            "batteryCurrent": None,
            "batteryConsumedMah": None,
            "signal": None,
            "signalRemrssi": None,
            "signalNoise": None,
            "signalRemnoise": None,
            "altitude": None,
            "absoluteAltitude": None,
            "climb": None,
            "speed": None,
            "airspeed": None,
            "groundspeed": None,
            "heading": None,
            "course": None,
            "mode": "UNKNOWN",
            "armed": False,
            "satellites": None,
            "gpsFixType": None,
            "hdop": None,
            "vdop": None,
            "attitude": None,
            "rollDeg": None,
            "pitchDeg": None,
            "yawDeg": None,
            "throttle": None,
            "homeDistance": None,
            "ekfOk": None,
            "lastStatusText": None,
            "lastCommandAck": None,
            "lastSeen": time.time(),
        }
    return vehicles[system_id]


def publish_vehicle(system_id: int):
    vehicles[system_id]["lastSeen"] = time.time()
    emit("telemetry", {**vehicles[system_id]})


def distance_meters(lat1, lon1, lat2, lon2):
    try:
        r = 6371000.0
        p1 = math.radians(lat1)
        p2 = math.radians(lat2)
        dp = math.radians(lat2 - lat1)
        dl = math.radians(lon2 - lon1)
        a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
        return r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    except Exception:
        return None


def request_full_telemetry(master, system_id, component_id=1):
    emit("log", {"level": "info", "message": f"Requesting telemetry streams from system {system_id}"})

    # Older style stream requests
    streams = [
        mavutil.mavlink.MAV_DATA_STREAM_ALL,
        mavutil.mavlink.MAV_DATA_STREAM_EXTENDED_STATUS,
        mavutil.mavlink.MAV_DATA_STREAM_POSITION,
        mavutil.mavlink.MAV_DATA_STREAM_EXTRA1,
        mavutil.mavlink.MAV_DATA_STREAM_EXTRA2,
        mavutil.mavlink.MAV_DATA_STREAM_EXTRA3,
        mavutil.mavlink.MAV_DATA_STREAM_RC_CHANNELS,
    ]

    for stream_id in streams:
        try:
            master.mav.request_data_stream_send(
                system_id,
                component_id,
                stream_id,
                10,   # 10 Hz
                1
            )
            time.sleep(0.05)
        except Exception as exc:
            emit("log", {"level": "warning", "message": f"request_data_stream failed for stream {stream_id}: {exc}"})

    # Modern per-message interval requests
    msg_ids = [
        mavutil.mavlink.MAVLINK_MSG_ID_HEARTBEAT,
        mavutil.mavlink.MAVLINK_MSG_ID_SYS_STATUS,
        mavutil.mavlink.MAVLINK_MSG_ID_GPS_RAW_INT,
        mavutil.mavlink.MAVLINK_MSG_ID_GLOBAL_POSITION_INT,
        mavutil.mavlink.MAVLINK_MSG_ID_ATTITUDE,
        mavutil.mavlink.MAVLINK_MSG_ID_VFR_HUD,
        mavutil.mavlink.MAVLINK_MSG_ID_HOME_POSITION,
        mavutil.mavlink.MAVLINK_MSG_ID_BATTERY_STATUS,
        mavutil.mavlink.MAVLINK_MSG_ID_RADIO_STATUS,
        mavutil.mavlink.MAVLINK_MSG_ID_LOCAL_POSITION_NED,
    ]

    for msg_id in msg_ids:
        try:
            master.mav.command_long_send(
                system_id,
                component_id,
                mavutil.mavlink.MAV_CMD_SET_MESSAGE_INTERVAL,
                0,
                msg_id,
                100000,  # 10 Hz in microseconds
                0, 0, 0, 0, 0
            )
            time.sleep(0.05)
        except Exception as exc:
            emit("log", {"level": "warning", "message": f"SET_MESSAGE_INTERVAL failed for msg {msg_id}: {exc}"})


def handle_message(master, msg):
    msg_type = msg.get_type()
    system_id = getattr(msg, 'get_srcSystem', lambda: None)()
    if system_id is None:
        return

    drone = ensure_vehicle(system_id)

    if msg_type == 'BAD_DATA':
        return

    if msg_type == 'HEARTBEAT':
        try:
            drone["armed"] = bool(master.motors_armed())
        except Exception:
            pass
        try:
            drone["mode"] = mavutil.mode_string_v10(msg)
        except Exception:
            pass
        try:
            base_mode = getattr(msg, "base_mode", 0)
            system_status = getattr(msg, "system_status", None)
            drone["ekfOk"] = bool(base_mode is not None)
        except Exception:
            pass

    elif msg_type == 'GLOBAL_POSITION_INT':
        lat = msg.lat / 1e7
        lon = msg.lon / 1e7
        rel_alt = msg.relative_alt / 1000.0
        abs_alt = msg.alt / 1000.0
        vx = getattr(msg, 'vx', 0) / 100.0
        vy = getattr(msg, 'vy', 0) / 100.0
        vz = getattr(msg, 'vz', 0) / 100.0
        speed = math.sqrt(vx * vx + vy * vy)

        drone["position"] = {"lat": safe_float(lat), "lng": safe_float(lon)}
        drone["altitude"] = safe_float(rel_alt, 2)
        drone["absoluteAltitude"] = safe_float(abs_alt, 2)
        drone["speed"] = safe_float(speed, 2)
        drone["groundspeed"] = safe_float(speed, 2)
        drone["climb"] = safe_float(-vz, 2)
        hdg = getattr(msg, "hdg", None)
        if hdg is not None and hdg != 65535:
            drone["heading"] = safe_float(hdg / 100.0, 1)
            drone["course"] = safe_float(hdg / 100.0, 1)

        if drone["home"] is None:
            drone["home"] = {"lat": safe_float(lat), "lng": safe_float(lon)}

        if drone["home"] and drone["position"]:
            d = distance_meters(
                drone["home"]["lat"], drone["home"]["lng"],
                drone["position"]["lat"], drone["position"]["lng"]
            )
            drone["homeDistance"] = safe_float(d, 1)

        publish_vehicle(system_id)

    elif msg_type == 'GPS_RAW_INT':
        drone["satellites"] = getattr(msg, 'satellites_visible', None)
        drone["gpsFixType"] = getattr(msg, 'fix_type', None)
        eph = getattr(msg, 'eph', None)
        epv = getattr(msg, 'epv', None)
        drone["hdop"] = safe_float(eph / 100.0, 2) if eph not in (None, 65535) else None
        drone["vdop"] = safe_float(epv / 100.0, 2) if epv not in (None, 65535) else None
        publish_vehicle(system_id)

    elif msg_type == 'SYS_STATUS':
        if getattr(msg, 'battery_remaining', None) is not None and msg.battery_remaining != -1:
            drone["battery"] = msg.battery_remaining

        voltage_battery = getattr(msg, 'voltage_battery', None)
        if voltage_battery is not None and voltage_battery != 65535:
            drone["batteryVoltage"] = safe_float(voltage_battery / 1000.0, 2)

        current_battery = getattr(msg, 'current_battery', None)
        if current_battery is not None and current_battery != -1:
            drone["batteryCurrent"] = safe_float(current_battery / 100.0, 2)

        drone["batteryConsumedMah"] = getattr(msg, 'battery_remaining', None)
        publish_vehicle(system_id)

    elif msg_type == 'BATTERY_STATUS':
        voltages = getattr(msg, 'voltages', None)
        if voltages:
            valid = [v for v in voltages if v not in (0, 65535)]
            if valid:
                drone["batteryVoltage"] = safe_float(sum(valid) / 1000.0, 2)
        current_battery = getattr(msg, 'current_battery', None)
        if current_battery not in (None, -1):
            drone["batteryCurrent"] = safe_float(current_battery / 100.0, 2)
        current_consumed = getattr(msg, 'current_consumed', None)
        if current_consumed not in (None, -1):
            drone["batteryConsumedMah"] = current_consumed
        battery_remaining = getattr(msg, 'battery_remaining', None)
        if battery_remaining not in (None, -1):
            drone["battery"] = battery_remaining
        publish_vehicle(system_id)

    elif msg_type == 'RADIO_STATUS':
        drone["signal"] = getattr(msg, 'rssi', None)
        drone["signalRemrssi"] = getattr(msg, 'remrssi', None)
        drone["signalNoise"] = getattr(msg, 'noise', None)
        drone["signalRemnoise"] = getattr(msg, 'remnoise', None)
        publish_vehicle(system_id)

    elif msg_type == 'HOME_POSITION':
        lat = getattr(msg, 'latitude', 0) / 1e7
        lon = getattr(msg, 'longitude', 0) / 1e7
        drone["home"] = {"lat": safe_float(lat), "lng": safe_float(lon)}
        publish_vehicle(system_id)

    elif msg_type == 'ATTITUDE':
        roll = getattr(msg, "roll", None)
        pitch = getattr(msg, "pitch", None)
        yaw = getattr(msg, "yaw", None)
        drone["attitude"] = {
            "roll": safe_float(roll, 4),
            "pitch": safe_float(pitch, 4),
            "yaw": safe_float(yaw, 4),
        }
        drone["rollDeg"] = safe_float(math.degrees(roll), 1) if roll is not None else None
        drone["pitchDeg"] = safe_float(math.degrees(pitch), 1) if pitch is not None else None
        drone["yawDeg"] = safe_float(math.degrees(yaw), 1) if yaw is not None else None
        publish_vehicle(system_id)

    elif msg_type == 'VFR_HUD':
        drone["airspeed"] = safe_float(getattr(msg, 'airspeed', None), 2)
        drone["groundspeed"] = safe_float(getattr(msg, 'groundspeed', None), 2)
        drone["speed"] = safe_float(getattr(msg, 'groundspeed', None), 2)
        drone["heading"] = getattr(msg, 'heading', None)
        drone["throttle"] = getattr(msg, 'throttle', None)
        if getattr(msg, 'alt', None) is not None:
            drone["altitude"] = safe_float(msg.alt, 2)
        if getattr(msg, 'climb', None) is not None:
            drone["climb"] = safe_float(msg.climb, 2)
        publish_vehicle(system_id)

    elif msg_type == 'LOCAL_POSITION_NED':
        vz = getattr(msg, 'vz', None)
        if vz is not None:
            drone["climb"] = safe_float(-vz, 2)
        publish_vehicle(system_id)

    elif msg_type == 'STATUSTEXT':
        text = getattr(msg, 'text', '')
        drone["lastStatusText"] = text
        emit("log", {"level": "info", "message": f"STATUSTEXT [{system_id}]: {text}"})
        publish_vehicle(system_id)

    elif msg_type == 'COMMAND_ACK':
        ack = {
            "command": getattr(msg, 'command', None),
            "result": getattr(msg, 'result', None),
        }
        drone["lastCommandAck"] = ack
        emit("log", {"level": "info", "message": f"COMMAND_ACK [{system_id}]: {ack}"})
        publish_vehicle(system_id)

    elif msg_type.startswith('OPEN_DRONE_ID'):
        emit("log", {"level": "info", "message": f"Open Drone ID message seen from system {system_id}: {msg_type}"})
        publish_vehicle(system_id)


def mavlink_loop():
    if mavutil is None:
        emit("log", {"level": "error", "message": "pymavlink is not installed. Run: pip install pymavlink"})
        while True:
            time.sleep(5)

    emit("log", {"level": "info", "message": f"Connecting to MAVLink on {MAVLINK_UDP}"})
    master = mavutil.mavlink_connection(MAVLINK_UDP)
    master.wait_heartbeat(timeout=30)
    emit("log", {"level": "info", "message": "MAVLink heartbeat received"})
    emit("log", {"level": "info", "message": f"Connected to system {master.target_system}"})

    try:
        request_full_telemetry(master, master.target_system or 1, master.target_component or 1)
    except Exception as exc:
        emit("log", {"level": "warning", "message": f"Telemetry request failed: {exc}"})

    while True:
        msg = master.recv_match(blocking=True, timeout=1)
        if msg is not None:
            handle_message(master, msg)

        while not command_queue.empty():
            item = command_queue.get()
            payload = item.get('payload', {})
            system_id = int(payload.get('systemId', 1))
            action = payload.get('action')
            altitude = float(payload.get('altitude', 10))
            target_component = 1

            try:
                if action == 'ARM':
                    master.target_system = system_id
                    master.target_component = target_component
                    master.arducopter_arm()

                elif action == 'DISARM':
                    master.target_system = system_id
                    master.target_component = target_component
                    master.arducopter_disarm()

                elif action == 'TAKEOFF':
                    master.mav.command_long_send(
                        system_id, target_component,
                        mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,
                        0, 0, 0, 0, 0, 0, 0, altitude
                    )

                elif action == 'LAND':
                    master.mav.command_long_send(
                        system_id, target_component,
                        mavutil.mavlink.MAV_CMD_NAV_LAND,
                        0, 0, 0, 0, 0, 0, 0, 0
                    )

                elif action == 'RTH':
                    master.mav.command_long_send(
                        system_id, target_component,
                        mavutil.mavlink.MAV_CMD_NAV_RETURN_TO_LAUNCH,
                        0, 0, 0, 0, 0, 0, 0, 0
                    )

                elif action.startswith('MODE:'):
                    _, custom_mode = action.split(':', 1)
                    custom_mode_int = int(custom_mode)
                    master.mav.set_mode_send(
                        system_id,
                        mavutil.mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED,
                        custom_mode_int
                    )

                elif action == 'REQUEST_STREAMS':
                    request_full_telemetry(master, system_id, target_component)

                emit("log", {"level": "info", "message": f"Sent command {action} to system {system_id}"})

            except Exception as exc:
                emit("log", {"level": "error", "message": f"Command {action} failed for system {system_id}: {exc}"})


def stdin_loop():
    while True:
        line = sys.stdin.readline()
        if not line:
            time.sleep(0.1)
            continue
        try:
            msg = json.loads(line)
            if msg.get('type') == 'command':
                command_queue.put(msg)
        except Exception as exc:
            emit("log", {"level": "error", "message": f"stdin parse failed: {exc}"})


if __name__ == '__main__':
    threading.Thread(target=flusher, daemon=True).start()
    threading.Thread(target=stdin_loop, daemon=True).start()
    mavlink_loop()