// AppLink status the node reports over the phone protocol (contract v1.1 section 5):
//  - SW (config burst, --wifiset) carries "AL" (AppLink on) and "ALPW" (password set) as its last keys on boards with AppLink
//  - --applink, --applink on/off answer with {"TYP":"AL","ON":0|1,"IP":"..","PORT":8002,"PW":0|1,"SES":0|1}

export interface AlStatus {
  on: boolean;
  ip: string;
  port: number;
  pw: boolean;
  ses: boolean;
  // when the app got it (a new object per answer, so a waiting caller sees every answer)
  at: number;
}

const flag = (v: unknown): boolean => v === 1 || v === true;

// {"TYP":"AL",...} -> status; null if it is not a usable AL answer
export const parseAlJson = (o: Record<string, unknown>, now: number = Date.now()): AlStatus | null => {
  if (o.TYP !== "AL" || o.ON === undefined) return null;
  return {
    on: flag(o.ON),
    ip: typeof o.IP === "string" ? o.IP : "",
    port: typeof o.PORT === "number" ? o.PORT : 8002,
    pw: flag(o.PW),
    ses: flag(o.SES),
    at: now,
  };
};
