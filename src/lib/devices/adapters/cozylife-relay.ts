import { DeviceAdapter, DeviceRecord, DevicePowerState } from "../types";
import { sendRelayCommand } from "./android-tv-relay";

/**
 * Smart plug CozyLife lewat NexbillAgent 1.7+ di jaringan lokal outlet (protokol "cozylife_relay").
 *
 * CozyLife tidak punya API cloud untuk NEXBILL, jadi perintahnya sama jalannya dengan TV relay:
 * app → Relay Hub → agent (WebSocket) → plug (TCP 5555). Lihat lib/devices/cozylife.ts untuk
 * protokolnya, dan lib/relay/capabilities.ts (checkPlugAllowed) untuk penjaga agent lama.
 */
async function power(device: DeviceRecord, action: "turnOn" | "turnOff" | "getState") {
  const result = await sendRelayCommand(device, action);
  if (!result.ok) throw new Error(result.error || `NexbillAgent gagal mengontrol smart plug CozyLife "${device.name}".`);
  return result;
}

export const cozylifeRelayAdapter: DeviceAdapter = {
  async turnOn(device) {
    await power(device, "turnOn");
  },
  async turnOff(device) {
    await power(device, "turnOff");
  },
  async getState(device): Promise<DevicePowerState> {
    try {
      return (await power(device, "getState")).state || "unknown";
    } catch {
      return "unknown";
    }
  },
};
