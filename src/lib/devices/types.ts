export type DeviceProtocol =
  | "tasmota_mqtt"
  | "tuya"
  | "sonoff_ewelink"
  | "http_generic"
  | "android_tv_adb"
  | "android_tv_relay"
  /** v1.7: smart plug CozyLife lewat NexbillAgent di LAN (lib/devices/cozylife.ts). */
  | "cozylife_relay"
  /** v1.9: NEXBILL PC Agent di seat PC gaming/warnet lewat NexbillAgent (lib/devices/adapters/pc-agent-relay.ts). */
  | "pc_agent_relay";
export type DevicePowerState = "on" | "off" | "unknown";

export interface DeviceRecord {
  id: string;
  outletId: string;
  name: string;
  protocol: DeviceProtocol;
  mqttTopic?: string | null;
  httpOnUrl?: string | null;
  httpOffUrl?: string | null;
  httpStatusUrl?: string | null;
  config?: string | null; // JSON string, provider-specific (tuya deviceId/switchCode, ewelink deviceid, etc.)
}

export interface DeviceAdapter {
  turnOn(device: DeviceRecord): Promise<void>;
  turnOff(device: DeviceRecord): Promise<void>;
  getState(device: DeviceRecord): Promise<DevicePowerState>;
}
