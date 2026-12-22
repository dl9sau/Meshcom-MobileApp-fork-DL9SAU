// Text frame from the app to the node: [len][0xA0][UTF-8 text], len = whole frame incl. the len byte.
// All limits count UTF-8 bytes, not characters (umlauts and emojis need 2 to 4 bytes).

// Longest frame the app sends. The len byte allows 255 and the ESP32 firmware takes that, but the RX
// characteristic of the nRF52 firmware only holds 250 bytes (configPrphConn(250, ...)). The MTU is not
// the limit: BleClient.write() writes with response, longer values go as a BLE long write.
export const BLE_FRAME_MAX = 250;

// text bytes which fit into one frame (2 header bytes)
export const BLE_TXT_MAX_BYTES = BLE_FRAME_MAX - 2;

const TXT_MSG_TYPE = 0xA0;

// builds the frame for a message or command. null if it does not fit: never send a wrapped len byte
export const buildTxtFrame = (text: string): DataView | null => {
  const enc = new TextEncoder().encode(text); // always utf-8

  if (enc.length > BLE_TXT_MAX_BYTES) return null;

  const frame = new Uint8Array(enc.length + 2);
  frame[0] = frame.length;
  frame[1] = TXT_MSG_TYPE;
  frame.set(enc, 2);

  return new DataView(frame.buffer);
};
