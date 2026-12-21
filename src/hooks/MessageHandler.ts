
  /**
 * Messages to and from the phone need to have flag if it is a Text, Pos Msg or it is a configuration
 * Text/Pos flag: 0x40
 * Config Flag: 0x80
 * Mheard Flag: 0x91
 * Data Flag: 0x44 -> GPS Info -> WX-Info -> JSON String starts with:
 * G - GPS
 * W - WX
 * 
 * Config Message Parameters: Callsign, Lat, Lon, altitude
 * Text/Pos Msg Format from Node:
 * LENGTH 1B - FLAG 1B - MSG xB
 * Config Format from Node:
 * LENGTH 1B - FLAG 1B - LENCALL 1B - Callsign - LAT 8B(Double) - LON 8B(Double) - ALT 4B(INT) - 1B SSID_Length - Wifi_SSID - 1B Wifi_PWD - Wifi_PWD 
 * - 1B APRS_PRIM_SEC - 1B APRS_SYMBOL - 4B SettingsMask - 1B HW-ID - 1B MOD-ID - 1B FW-Vers - 1B TX Pwr - 4B Frequency - 1B Comment Length - Comment - 0x00
 * 
 * FW-Vers is deprecated 
 * 
 * Pos APRS Message:
 * 055 ! !00007570 05 OE1KFR-12>*!4823.68N/01631.60E& 100 /A=200 09C0
 * 
 * Text APRS Msg:
 * 022 : !4A157992 85 OE1KFR>*:Test 0493
 * 
 * Dok: https://icssw.org/meshcom-2-0-protokoll/
*/


//import {useStorage, PosType, MsgType, ConfType, MheardType} from './UseStorage';
import ConfigStore from '../store/ConfStore';
import ShouldConfStore from '../store/ShouldConfNode';
import {aprs_char_table, aprs_pri_symbols} from '../store/AprsSymbols';
import {hwtable} from '../store/HwTable';
import {modtable} from '../store/ModTable';
import { format, compareAsc, isAfter, fromUnixTime, isBefore } from "date-fns";
import { stripPnSuffix } from "../utils/PnRetry";
import { parseAlJson } from '../transport/applink/AppLinkStatus';
import { normalizeNodeJson } from '../utils/NodeJson';
import GpsDataStore from '../store/GpsData';
import WxDataStore from '../store/WxData';
//import AprsCmtStore from '../store/AprsCmtStore';
import ScanI2CStore from '../store/ScanI2CStore';
import SensorSettingsStore from '../store/SensorSettings';
import { useRef } from 'react';
import { PosType, MsgType, ConfType, MheardType, MH_NA, SensorSettings, WxData, GpsData, WifiSettings, InfoData, InfoDataS1, InfoDataS2, NodeSettings, NodeSettingsS1, NodeSettingsS2, AprsSettings, Mheard, SensorSettingsS1, WifiSettings2 } from '../utils/AppInterfaces';
import ConfigObject from '../utils/ConfigObject';
import DatabaseService from '../DBservices/DataBaseService';
import NodeInfoStore from '../store/NodeInfoStore';
import NodeInfoStoreS1 from '../store/NodeInfoStoreS1';
import NodeInfoStoreS2 from '../store/NodeInfoStoreS2';
import NodeCmdStore from '../store/NodeCmdStore';
import BleConfigFinish from '../store/BLEConfFin';
import UpdateFW from '../store/UpdtFW';
import WifiSettingsStore from '../store/WifiSettings';
import MheardStaticStore from '../utils/MheardStaticStore';
import RelayCountService from '../utils/RelayCountService';
import AdjacencyService from '../utils/AdjacencyService';
import NodeRuntimeService from '../utils/NodeRuntimeService';
import StatsService from '../utils/StatsService';
import GatewayInference from '../utils/GatewayInferenceService';
import LinkRateService from '../utils/LinkRateService';
import HfHeardService from '../utils/HfHeardService';
import { computeGlobeState } from '../utils/GlobeState';
import { distanceKm } from '../utils/GeoUtils';
import NodeSettingsStore from '../store/NodeSettingsStore';
import NodeSettingsStoreS1 from '../store/NodeSettingsStoreS1';
import LogS from '../utils/LogService';
import AprsSettingsStore from '../store/AprSettingsStore';
import SensorSettingsS1Store from '../store/SensorSettingsS1';
import WifiSettingsStore2 from '../store/WiFiSettings2';
import { splitSn2 } from '../utils/NodeSettingsS2';


export function useMSG() {


    // If you introduce a new message flag, add it to phoncommands.cpp in the sendToPhone() function in the node firmware!

    // Position we store from POS JSON from Node. Needed for mheard distance etc.
    /*const latitude_ref = useRef<number>(0.0);
    const longitude_ref = useRef<number>(0.0);
    const altitude_ref = useRef<number>(0);*/
    const node_call_ref = useRef<string>("");
    const POS_DECIMALS = 4;


    const parseMsg = async (msg:DataView) => {


        // 0x00 at the end of msg indicates msg end!
        const msg_len = msg.byteLength;
        console.log("MSG Len: " + msg_len);
        const msgflag = msg.getUint8(0);
        console.log("MSG Flag: " + msgflag);
        let via_str = " ";

        // get current time and date
        let now_obj = new Date();
        let now_timestamp = now_obj.getTime();
        console.log("Timestamp Now: " + now_timestamp);

        const date_now = format(now_obj, "yyyy-MM-dd");
        let time = format(now_obj, "HH:mm:ss");
        console.log("Date - Time: " + date_now + " - " + time);



        switch (msgflag) {

            case 0x40: {
                // first byte indicates Text or Pos Msg
                // : = Text
                // ! = Pos
                // length 1B - Msg ID 1B - Text
                // 068 : !4A1579EF 85 OE1KFR>*:Hab es schon gefunden. In die Spec schauen hilft ) 1483
                // MsgID from Node after sending TxtMsg: 14 A0 41 70 70 20 2D 3E 20 4E 6F 64 65 20 2D 3E 20 41 70 70

                const msg_type = msg.getUint8(1);
                let call_len = 0;
                const call_offset = 7; // 8th byte 
                const text_offset_call = 4; // 4th byte after callsign ends
                let text_offset = 0;
                let from_callsign_ = "";
                let to_callsign_ = "";
                let node_hops = -1;   // hops of this packet (0 = direct), for persisting on the position
                let node_via = "";    // route path string, for persisting on the position
                // msg_id is written little-endian on the wire (wire-format §1.1)
                const msgID = msg.getUint32(2, true);
                console.log("MSGID: " + msgID);
                let route_calls = false;
                let isDM_ = 0;    // flag broadcast or DM message
                let dm_callsign = "";
                let timestamp_node = 0;
                let isGrpMsg_ = 0;
                let grpNum_ = 0;
                let node_path: string[] = []; // full RF path (origin + relays), for HF-local learning
                
                // if txt or pos msg extract callsign
                let call_arr: number[] = [];

                // if we have a via message with more than one callsign, store it here
                // msg could be: 048 ! x040AA66D 04 0 OE1KFR-2,OE1KFR-1>*!4814.28N/01619.00E# 0 /A=242 0969
                // if we have a * after the > indicates it is a broadcast message, Callsingstring >* is broadcast
                // Direct Message example: 
                // 034 : x00025236 05 0 OE1KFR-4>OE1KFR-2:Test HW:09 MOD:03 FCS:06FD V:0E
                // instead of >* we have >CALLSIGN:

                let route_arr: number[] = [];


                if(msg_type === 58 || msg_type === 33){

                    // from callsign extraction
                    for (let i = 0; i < msg_len; i++) {
                        //stop if > or colon sign comes and store index to call len
                        // ascci 62 = > and ascii 44 = ,

                        
                        if(msg.getUint8(i + call_offset) === 62){

                            call_len = i - 1;
                            break;
                        }

                        if(msg.getUint8(i + call_offset) === 44) {

                            route_calls = true;
                            //console.log("Msg has route info");

                            call_len = i - 1;
                            break;
                        }

                        call_arr[i] = msg.getUint8(i + call_offset);
                        
                    }

                    //console.log("Call Len: " + call_len);
                    from_callsign_ = convBARRtoStr(call_arr);
                    console.log("From Call: " + from_callsign_);

    
                    text_offset = call_offset + text_offset_call + call_len;
                    //console.log("Text Offset: " + text_offset);

                    // if we have colon, we got a via message with additional callsigns as route
                    if(route_calls){
                        //console.log("Getting all callsigns");

                        for (let i = 0; i < msg_len; i++) {

                            if(msg.getUint8(i + call_offset) === 62){

                                call_len = i - 1;
                                text_offset = call_offset + text_offset_call + call_len;
                                //console.log("Text Offset Route: " + text_offset);

                                break;
                            }

                            route_arr[i] = msg.getUint8(i + call_offset);
                        }

                        const route_callstr = convBARRtoStr(route_arr);
                        //console.log("Route Calls str: " + route_callstr);

                        const route_call_arr = route_callstr.split(",");
                        const route_call_cnt = route_call_arr.length;
                        //console.log(route_call_cnt + " Calls in route");

                        // assemble the via string
                        
                        for(let j=0; j<route_call_cnt; j++){

                            if(j < (route_call_cnt - 1)){
                                via_str += route_call_arr[j] + " > ";
                            } else {
                                via_str += route_call_arr[j];
                            }
                        }

                        console.log("Route Calls: " + via_str);

                        // count unique nodes relayed to us via our direct neighbour.
                        // last call in the route = node we heard directly (neighbour),
                        // every call before it reached us "via" that neighbour.
                        if (route_call_cnt >= 2) {
                            // every relay in the path forwarded what sits before it, so
                            // credit them all - not just our own direct neighbour
                            RelayCountService.addForwardedAlongPath(route_call_arr);
                            // consecutive calls in the path are mutual direct neighbours -
                            // learn each node's direct-neighbour set (works for far nodes too).
                            // WE are the neighbour of the last hop (we heard it on RF) but do
                            // not appear in the path, so append our own call - otherwise every
                            // direct neighbour is short by one and our own node has no set at all.
                            AdjacencyService.addPath([...route_call_arr, node_call_ref.current]);
                        }

                        // every station in this path was on the air, and the LAST hop is one
                        // whose RF we received ourselves - it counts for the "unique stations"
                        // figure even if it never beaconed (see StatsService.notePath). The
                        // relays further out are only trusted where the path is provably
                        // HF-local, which is the two `true` calls below.
                        StatsService.notePath(route_call_arr, node_call_ref.current, false);

                        // record hop count + route path for the originating node
                        node_hops = route_call_cnt - 1;
                        node_via = via_str;
                        node_path = route_call_arr; // origin + every relay
                        NodeRuntimeService.setPath(route_call_arr[0], node_hops, node_via);

                        // A position path is treated as HF-local: every node in it goes
                        // into the globe marker's "local" evidence. Positions ONLY (msg_type
                        // 33 = '!'): text/message paths can carry far relays, so those are
                        // trusted only with gw==0 (see below).
                        // NOT gw-checked here, and that is a known gap - a gateway does
                        // re-transmit internet positions on RF by default (backlog B9,
                        // HfHeardService header). Left as is on purpose: never observed in
                        // the field, and the filter would cost most of what we learn.
                        if (msg_type === 33) {
                            HfHeardService.mark(route_call_arr, Date.now());
                            // these path nodes are now confirmed HF-local -> ratchet any
                            // earlier 'solid' messages from them to 'dim' (globe ratchet)
                            DatabaseService.ratchetGlobeToLocal(route_call_arr);
                            // ... and every relay in it counts as an HF station on the air
                            StatsService.notePath(route_call_arr, node_call_ref.current, true);
                        }

                    } else if (from_callsign_ !== "") {
                        // direct reception (no relay in path) -> 0 hops
                        node_hops = 0;
                        node_via = from_callsign_;
                        node_path = [from_callsign_];
                        NodeRuntimeService.setPath(from_callsign_, node_hops, node_via);
                        // heard with no relay in between -> the sender is a direct neighbour
                        // of ours (this case produced no adjacency at all before)
                        AdjacencyService.addPath([from_callsign_, node_call_ref.current]);
                    }

                    // D1b: whoever stands directly in FRONT of the first relay was heard by
                    // that relay on RF - unless it fed the message in from the internet. We
                    // collect those senders per first hop here, for positions and messages
                    // alike (this sits before the two type branches on purpose); the node's
                    // own advertised neighbour count decides later, see the service.
                    GatewayInference.observePath(node_path, Date.now(), node_call_ref.current);

                    // Node-supplied unix timestamp (BLE notification trailer, wire-format §4.3).
                    // Read for every 0x40 text/pos frame, not only when a via path is present.
                    if (msg_len >= 5) {
                        const unix_time = msg.getUint32(msg_len - 5, false) * 1000; // convert to ms
                        console.log("Node Unix Time: " + unix_time);
                        const node_time = format(unix_time, "HH:mm:ss");
                        const node_date = format(unix_time, "yyyy-MM-dd");
                        console.log("Node Date: " + node_date);
                        console.log("Node Time: " + node_time);
                        // only accept if after 2024-01-01 and not more than 24h in the future
                        if(isAfter(unix_time, new Date(2024,1,1)) && isBefore(unix_time, now_timestamp + /*24h */ 86400000)){
                            timestamp_node = unix_time;
                        } else {
                            console.log("Node Time not valid! Using current time!");
                        }
                    }

                    // Learn HF-local nodes from a gw=0 TEXT message (byte6 0x80 = msg_server
                    // clear). msg_server is the network-wide gateway/loop-protection flag:
                    // it MUST be set on anything that passed a gateway/server (a missing bit
                    // would let messages loop and DoS the servers), so gw=0 provably means
                    // pure node-to-node HF -> origin + every relay in node_path are HF-local.
                    // Same treatment as a position path (which is HF-only by firmware design
                    // regardless of gw); a gw=1 text may have come from the internet, so it
                    // is NOT trusted. (This replaced a TG9-specific rule that rested on the
                    // fragile server-side "TG9 is local" convention.)
                    if (msg_type === 58 && (msg.getUint8(6) & 0x80) === 0 && node_path.length > 0) {
                        HfHeardService.mark(node_path, Date.now());
                        DatabaseService.ratchetGlobeToLocal(node_path);
                        StatsService.notePath(node_path, node_call_ref.current, true);
                    }

                    /**
                     * Since 4.35p July 11 there is a new VIA function which routes messages over a specific node.
                     * A Group message is also a DM but to a number instead of a callsign.
                     * New format: OE1KFR-7>OE1KFR-1,9:test       (group via OE1KFR-1)
                     *             OE1KFR-7>OE1KFR-1,OE1KFR-2:hello (DM via OE1KFR-1)
                     *             OE1KFR-7>OE1KFR-1,*:hello       (broadcast via OE1KFR-1)
                     * Old format: OE1KFR>*:Test                   (broadcast, no via)
                     *             OE1KFR-4>OE1KFR-2:Test          (DM, no via)
                     * The last routing element before ':' / '!' determines the message type.
                     * Intermediate via nodes are ignored.
                     */

                    // Absolute byte position of '>' (right after from-callsign)
                    const gt_abs_pos = call_offset + call_len + 1;

                    // Search for the message separator after '>':
                    // msg_type 58 (':') for text, 33 ('!') for pos
                    let sep_pos = -1;
                    for (let i = gt_abs_pos + 1; i < msg_len; i++) {
                        if (msg.getUint8(i) === msg_type) {
                            sep_pos = i;
                            break;
                        }
                    }

                    if (sep_pos !== -1) {
                        // Text/pos data starts right after the separator
                        text_offset = sep_pos + 1;

                        // Find the last ',' between '>' and the separator.
                        // The element after it is the final routing target.
                        let last_sep_pos = gt_abs_pos;
                        for (let i = gt_abs_pos + 1; i < sep_pos; i++) {
                            if (msg.getUint8(i) === 44) { // ','
                                last_sep_pos = i;
                            }
                        }

                        // Extract the final routing element
                        let last_elem_arr: number[] = [];
                        let elem_idx = 0;
                        for (let i = last_sep_pos + 1; i < sep_pos; i++) {
                            last_elem_arr[elem_idx++] = msg.getUint8(i);
                        }
                        const last_elem_str = convBARRtoStr(last_elem_arr);
                        console.log("Last routing element: " + last_elem_str);

                        if (last_elem_str === "*") {
                            isDM_ = 0;
                            console.log("Broadcast Message received");
                        } else {
                            isDM_ = 1;
                            dm_callsign = last_elem_str;
                            to_callsign_ = dm_callsign;
                            console.log("DM Dest. Callsign: " + dm_callsign);

                            // A pure number means group message
                            if (!isNaN(+dm_callsign) && dm_callsign.trim() !== "") {
                                isGrpMsg_ = 1;
                                grpNum_ = +dm_callsign;
                                console.log("Group Message Nr: " + grpNum_);
                            }
                        }

                        // --- DL9SAU deviation from upstream (only this): upstream IGNORES
                        // the VIA node(s) and shows nothing; we surface them. Extract
                        // everything between '>' and the last ',' (the VIA node(s)) and
                        // insert them into the via line after the origin (viaRelays drops
                        // the origin == fromCall). Each VIA node is wrapped in [brackets]
                        // to set it apart from the actual RF relay hops, e.g.
                        // "🌐 via [DB0KH-11] > DB0FRI-12".
                        if (last_sep_pos > gt_abs_pos) {
                            let via_prefix_arr: number[] = [];
                            let vp_idx = 0;
                            for (let i = gt_abs_pos + 1; i < last_sep_pos; i++) {
                                via_prefix_arr[vp_idx++] = msg.getUint8(i);
                            }
                            const via_prefix = convBARRtoStr(via_prefix_arr).split(",").map(s => s.trim()).filter(s => s !== "").map(s => "[" + s + "]");
                            if (via_prefix.length > 0) {
                                const vparts = via_str.split(" > ").map(p => p.trim()).filter(p => p !== "");
                                via_str = (vparts.length >= 1
                                    ? [vparts[0], ...via_prefix, ...vparts.slice(1)]
                                    : [from_callsign_, ...via_prefix]).join(" > ");
                            }
                        }
                    }
                }


                // Textmessage
                if (msg_type === 58) {

                    console.log("Text Msg received");

                    // check if it needs to notify. new connect buffer gets sent from node and we dont't want to notify for them
                    // byte index 5 indicates that
                    // byte 5 mit 0x20 maskieren
                    // wenn 1 kein notify
                    // wenn 0 notify

                    let notify_ = 1;

                    if((msg.getUint8(6) & 0x20) !== 0){

                        notify_ = 0;
                        console.log("Message wants notify");

                    } 

                    //get text
                    let txt_arr: number[] = [];

                    
                    for (let i = 0; i < msg_len; i++) {
                        //read till 0x00 byte in APRS msg
                        if (msg.getUint8(i + text_offset) === 0) break;
                        txt_arr[i] = msg.getUint8(i + text_offset);
                    }

                    let msg_text_ = convBARRtoStr(txt_arr);
                    
                    console.log("Msg Text: " + msg_text_);

                    // ignore the timestamp messages
                    if(msg_text_.startsWith("{CET}")){
                        console.log("Discarding Timestamp Message from Lora Network Server!");
                        return
                    }

                    // if the message starts with [I2C- we got a I2C scan result from node
                    if(msg_text_.startsWith("[I2C-")){
                        console.log("I2C Scan Result received: " + msg_text_);

                        // update ScanI2CStore
                        ScanI2CStore.update(s => {s.scanresult = msg_text_});

                        return;
                    }

                    // Battery values
                    let bat_volt_ = 0.0;
                    let bat_perc_ = 0.0;

                    // if a message starts with -- we got a command ack from node which was triggered by a textcommand or serial command
                    if(msg_text_.startsWith("--")){

                        console.log("CMD Ack received: " + msg_text_);

                        // surface the raw response to the Advanced-Settings command
                        // console (seq bumps so the UI recognises each fresh answer)
                        NodeCmdStore.update(s => { s.resp = msg_text_; s.seq = s.seq + 1; });

                        // split up to cmd and value
                        const cmd_str_arr:string [] = msg_text_.split(" "); 

                        // commands from phone we don't show in chat
                        let show_msg = true;

                        switch (cmd_str_arr[0]){

                            case "--gateway": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.gw_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.gw_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--bme": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.bme_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.bme_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--bmp": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.bmp_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.bmp_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--bmx": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.bmp_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.bmp_on = false});
                                    ConfigStore.update(s => {s.config.bme_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--gps": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.gps_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.gps_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--display": {
                                if(cmd_str_arr[1] === "off"){
                                    ConfigStore.update(s => {s.config.display_off = true});
                                } else {
                                    ConfigStore.update(s => {s.config.display_off = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--button": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.button_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.button_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--track": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.track_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.track_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--BAT": {
                                console.log("BAT Info received");
                                // —BAT 9.99 999 first value voltag, second percentage

                                bat_volt_ = +cmd_str_arr[1];
                                bat_perc_ = +cmd_str_arr[2];
                                console.log("BAT Volt: " + bat_volt_);
                                console.log("BAT: " + bat_perc_ + "%");

                                // update config
                                ConfigStore.update(s => {
                                    s.config.bat_volt = bat_volt_;
                                    s.config.bat_perc = bat_perc_;
                                });


                                show_msg = false;
                                break;
                            }

                            case "--txpower": {
                                let tx_pwr_ = +cmd_str_arr[1];

                                if(tx_pwr_ >= 1 && tx_pwr_ <= 30){
                                    ConfigStore.update(s => {s.config.tx_pwr = tx_pwr_});
                                } else {
                                    console.log("Wrong TX-Pwr Value!");
                                }

                                show_msg = false;
                                break;
                            }

                            /*case "--atxt": {
                                let aprs_cmt = cmd_str_arr[1];
                                console.log("-Mhandler APRS Comment: " + aprs_cmt);

                                if(aprs_cmt !== "none" && aprs_cmt.length > 0){
                                    AprsCmtStore.update(s => {s.aprsCmt = aprs_cmt});
                                }

                                show_msg = false;
                                break;
                            }*/

                            case "--onewire": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.onewire_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.onewire_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--lps33": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.lps33_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.lps33_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--mesh": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.mesh_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.mesh_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--680": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.bme680_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.bme680_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--811": {
                                if(cmd_str_arr[1] === "on"){
                                    ConfigStore.update(s => {s.config.mcu811_on = true});
                                } else {
                                    ConfigStore.update(s => {s.config.mcu811_on = false});
                                } 
                                show_msg = false;
                                break;
                            }

                            case "--utcoff": {
                                let utcoff_ = +cmd_str_arr[1];
                                console.log("UTC Offset: " + utcoff_);
                                if(utcoff_ >= -15 && utcoff_ <= 30){
                                    ConfigStore.update(s => {s.config.node_utc_offset = utcoff_});
                                } else {
                                    console.log("Wrong UTC Offset Value!");
                                }

                                show_msg = false;
                                break;
                            }

                            default: console.log("CMD Message Ack not known!");
                        }
                        if(!show_msg) return;
                    }

                    // if the message is a DM remove trailing {NNN (node-appended PN counter)
                    if(msg_text_.includes("{") && isDM_ === 1. && from_callsign_ === node_call_ref.current){
                        // only the trailing {NNN the node appended, a "{" inside the text stays
                        msg_text_ = stripPnSuffix(msg_text_);
                    }

                    // set the time if it is a valid time
                    if(timestamp_node !== 0){
                        now_timestamp = timestamp_node;
                        time = format(timestamp_node, "HH:mm:ss");
                    }

                    // add it to DB
                    if(from_callsign_ !== "response"){

                        // count incoming text messages per node (skip -- command echoes)
                        if (!msg_text_.startsWith("--")) {
                            NodeRuntimeService.incMsg(from_callsign_);
                        }

                        const newMsgDB: MsgType = {
                            timestamp:now_timestamp,
                            msgNr:msgID,
                            msgTime:time,
                            fromCall: from_callsign_,
                            toCall: to_callsign_,
                            msgTXT: msg_text_,
                            via: via_str,
                            ack:0,
                            isDM: isDM_,
                            isGrpMsg: isGrpMsg_,
                            grpNum: grpNum_,
                            notify:notify_,
                            // byte 6 = MAX-HOP+flags; bit 0x80 = already ran via MQTT gateway
                            gw: (msg.getUint8(6) & 0x80) ? 1 : 0
                        }

                        // freeze the globe verdict NOW (at receive) on the in-memory
                        // object too, not just in the DB. Otherwise the live object has
                        // no gwState and globeEl re-computes it every render against the
                        // session-growing stores (mheard/positions/HfHeard) -> a message
                        // could dim mid-session but show its frozen (undimmed) DB value
                        // after a restart. Freezing here keeps in-memory == persisted.
                        newMsgDB.gwState = computeGlobeState(newMsgDB);

                        // gateway registry (D1): the gw bit plus the route path tell us
                        // WHICH node gatewayed this - see GatewayInferenceService for the
                        // three cases. Needs the frozen gwState, so it has to sit after the
                        // line above. Command echoes ("--") never carry a foreign path.
                        if (!msg_text_.startsWith("--")) {
                            GatewayInference.note(newMsgDB.gw ?? 0, newMsgDB.gwState, node_path,
                                node_call_ref.current);
                        }

                        // app-wide receive stats (from others, skip -- command echoes):
                        // sorted by how it reached us (direct / relayed-HF / gateway) and
                        // whether it is a channel message or a direct message. Group
                        // messages carry isDM=1 too, so a real DM needs isGrpMsg!==1.
                        if (!msg_text_.startsWith("--")) {
                            StatsService.countMsg(from_callsign_, node_hops, newMsgDB.gwState,
                                isDM_ === 1 && isGrpMsg_ !== 1, node_call_ref.current);
                        }

                        return (newMsgDB);
                    }
                }

                // Posmessage
                if (msg_type === 33){

                    console.log("Pos Msg received");

                    // ! xAE48D54D 05 1 0 9V1LH-1,OE1KBC-12>*!0122.64N/10356.52E#/B=005/A=000161/P=1004.9/H=40.2/T=28.9/Q=1005.4 HW:04 MOD:03 FCS:15D5 FW:17 LH:09
                    // Postext: 4711.55N/01444.60E_MeshCom Zeltweg /B=089/A=002451  -> Message with a comment

                    
                    //get text
                    let pos_arr:number[] = [];

                    //hardware string of node
                    let hw_str:string = "";

                    // last 2x4 bytes are checksum
                    for(let i=0; i< (msg_len); i++){

                        if((msg.getUint8(i + text_offset)) === 0) {
                            //get HW ID
                            const hw_id =  msg.getUint8(i + text_offset + 1);
                            //console.log("HW ID: " + hw_id);
                            hw_str = hwtable[hw_id];
                            console.log("HW String: " + hw_str);

                            break;
                        }

                        pos_arr[i] = msg.getUint8(i + text_offset);
                        
                    }

                    const pos_text_ = convBARRtoStr(pos_arr);
                    console.log("Postext: " + pos_text_);



                    // lat hat nur 4 stellen vor dem . bis 90 grad = ersten zwei Stellen deg
                    // lon 5 stellen vor dem  . = ersten drei Stellen deg weil bis 180 grad beides mit leading zeros

                    // APRS Format has a fixed length, get lat lon from MsgTxT Ex: 4814.23N/01618.97Eu

                    const lat_lon_str = pos_text_.slice(0, 19);
                    console.log("Lat/Lon String: " + lat_lon_str);

                    // get W/E info and multiply longitude by -1 if W
                    const long_dir = lat_lon_str.slice(17, 18);
                    console.log("E/W Long Direction: " + long_dir);

                    // get N/S info and multiply latitude by -1 if S
                    const lat_dir = lat_lon_str.slice(7, 8);
                    console.log("N/S Lat Direction: " + lat_dir);

                    // get the rest of the string if there are telemetry data and comments
                    // 4711.55N/01444.60E_MeshCom Zeltweg /B=089/A=002451 
                    // 4814.23N/01618.97Eu/B=100/A=000787

                    let telemetry_str = "";
                    let str_split:string [] = [];
                    let aprs_cmt = "";

                    if (pos_text_.length > 19) {
                        telemetry_str = pos_text_.slice(20, pos_text_.length);
                        console.log("Telemetry String: " + telemetry_str);
                        str_split = telemetry_str.split("/");

                        // check if we have a comment and extract it
                        if (pos_text_.charAt(19) !== '/' && pos_text_.charAt(19) !== ' ') {

                            let char_index = 19

                            for(let i=char_index; i<pos_text_.length; i++){
                                if(pos_text_.charAt(i) === '/'){
                                    char_index = i;
                                    break;
                                } else {
                                    char_index = i;
                                }
                            }

                            aprs_cmt = pos_text_.slice(19,char_index);
                            console.log("APRS Comment: " + aprs_cmt);
                        }
                    }

                    // Process LAT / LON and convert to Degree with Decimals

                    const splitSign = lat_lon_str.charAt(8);
                    //console.log("Splitsign: " + splitSign);
                    const latlon_arr = lat_lon_str.split(splitSign);
                    
                    let latitude = latlon_arr[0];
                    //console.log("Lat Str: " + latitude);
                    
                    // separate degree, minutes and decimals of minutes
                    // remove N/S from Lat at the end of str
                    latitude = latitude.slice(0, latitude.length - 1);

                    const lat_substr = latitude.split(".");
                    const lat_substr_deg_len = lat_substr[0].length;
                    //console.log("Lat Substr Len: " + lat_substr_deg_len);

                    const lat_deg = lat_substr[0].slice(0,lat_substr_deg_len -2);
                    //console.log("Lat Deg: " + lat_deg);

                    const lat_min = lat_substr[0].slice(lat_substr_deg_len - 2,lat_substr_deg_len);
                    //console.log("Lat Min: " + lat_min);

                    const lat_min_dec = lat_substr[1].slice(0,lat_substr[1].length);
                    //console.log("Lat Min Dec: " + lat_min_dec);

                    // rearrange to min with decimals
                    const minute_str = lat_min + "." + lat_min_dec;
                    
                    let minute_nr = +minute_str;
                    
                    // calculate degree with decimals
                    minute_nr = minute_nr / 60;
                    //console.log("Lat Minute Nr: " + minute_nr);
                    let lat_degree_final = +lat_deg + minute_nr;

                    // assemble longitude and calculate. Longitude
                    let longitude = latlon_arr[1];
                    // has fixed length
                    longitude = longitude.slice(0, 8);
                    //console.log("Longitude String: " + longitude);


                    // separate degree, minutes and decimals of minutes
                    const lon_substr = longitude.split(".");
                    const lon_substr_deg_len = lon_substr[0].length;

                    const lon_deg = lon_substr[0].slice(0,lon_substr_deg_len -2);

                    //console.log("Lon Deg: " + lon_deg);

                    const lon_min = lon_substr[0].slice(lon_substr_deg_len - 2,lon_substr_deg_len);
                    //console.log("Lon Min: " + lon_min);

                    const lon_min_dec = lon_substr[1].slice(0,lon_substr[1].length);
                    //console.log("Lon Min Dec: " + lon_min_dec);

                    // rearrange to min with decimals
                    const lon_minute_str = lon_min + "." + lon_min_dec;
                    //console.log("Lon Minute Str: " + lon_minute_str);
                    let lon_minute_nr = +lon_minute_str;
                    // calculate degree with decimals
                    lon_minute_nr = lon_minute_nr / 60;
                    //console.log("Lon Minute Nr: " + lon_minute_nr);
                    let lon_degree_final = +lon_deg + lon_minute_nr;

                    // assign correct sign if W/E direction
                    if(long_dir === "W"){
                        lon_degree_final = lon_degree_final * -1.0;
                    }
                    // assign correct sign if S/N direction
                    if(lat_dir === "S"){
                        lat_degree_final = lat_degree_final * -1.0;
                    }


                    // round to 5 decimals
                    lat_degree_final = Math.round(lat_degree_final * 10000) / 10000;
                    lon_degree_final = Math.round(lon_degree_final * 10000) / 10000;

                    // avoid 0.0 / 0.0 POS
                    if(lat_degree_final === 0.0 && lon_degree_final === 0.0) break;
                    

                    console.log("Pos Msg Latitude: " + lat_degree_final);
                    console.log("Pos Msg Longitude: " + lon_degree_final);

                    //check which additional info we got. 
                    let alt_string = "0";
                    let bat_str = "0";
                    let alt_nr_meter = 0;   // 0 is a valid value !! TODO change that!
                    let pressure_ = 0;
                    let humidity_ = 0;
                    let temperature_ = 999; // 0 would be a valid value!
                    let qnh_ = 0;
                    let temp_out_ = 999;
                    let gas_res_ = 0;
                    let co2_ = 0;
                    let data_vers_ = 0;
                    let alt_press_ = 0;  // currently F indicator is altitude from pressure but should be QFE, which is not ready implemented!
                    let groups_str = "";  // booked talk groups from the R= field (see below)
                    let ncnt_ = 0;        // neighbour count from the "N<number>" field (2nd source; max wins vs. mheard)
                    //let qfe_ = 0;

                    // NEW-POS: 099 ! xA4ED0019 05 0 1 OE1KFR-2>*!4814.35N/01619.05E#/A=000804/P=984.3/H=48.0/T=20.7/O=20.8/F=243/G=36.3/V=3 HW:10 MOD:03 FCS:146D FW:1D LH:0A
                    
                    if(str_split.length >= 1){

                        console.log("Telemetry Data received!");

                        //check what field has which info
                        for(let i=0; i<str_split.length; i++){

                            const fieldinfo = str_split[i].slice(0,2);
                            console.log("Field Info: " + fieldinfo);
                            const value_str = str_split[i].slice(2);
                            console.log("Value: " + value_str);

                            // neighbour count "N<number>" (no '=', upstream format e.g. "N5").
                            // 2nd source next to the mheard NCNT; the larger value wins at
                            // display time. Handled before the "X=" switch (different shape).
                            if (str_split[i].startsWith("N") && str_split[i].length >= 2 && !isNaN(+str_split[i].slice(1))) {
                                ncnt_ = +str_split[i].slice(1);
                                console.log("Neighbour Count: " + ncnt_);
                                continue;
                            }

                            switch (fieldinfo){

                                case "A=": {
                                    alt_nr_meter = convertAlt(value_str);
                                    console.log("Altitude: " + alt_nr_meter);
                                    break;
                                }
                                case "B=": {
                                    // remove leading zeros
                                    bat_str = value_str;
                                    if (bat_str.startsWith("0")) {
                                        bat_str = bat_str.slice(1);
                                    }
                                    if (bat_str.startsWith("0")) {
                                        bat_str = bat_str.slice(1);
                                    }
                                    console.log("Battery: " + bat_str);
                                    break;
                                }
                                case "P=": {

                                    pressure_ = +value_str;
                                    console.log("Pressure: " + pressure_);
                                    break;
                                }
                                case "H=": {

                                    humidity_ = +value_str;
                                    console.log("Humidity: " + humidity_);
                                    break;
                                }
                                case "T=": {

                                    temperature_ = +value_str;
                                    console.log("Temperature: " + temperature_);
                                    break;
                                }
                                case "Q=": {

                                    qnh_ = +value_str;
                                    console.log("QNH: " + qnh_);
                                    break;
                                }
                                case "O=": {

                                    temp_out_ = +value_str;
                                    console.log("Temp Out: " + temp_out_);
                                    break;
                                }
                                case "G=": {

                                    gas_res_ = +value_str;
                                    console.log("Gas Resistance: " + gas_res_);
                                    break;
                                }
                                case "V=": {

                                    data_vers_ = +value_str;
                                    console.log("Data Version: " + data_vers_);
                                    break;
                                }
                                case "C=": {

                                    co2_ = +value_str;
                                    console.log("CO2: " + co2_);
                                    break;
                                }
                                case "R=": {
                                    // the talk groups a node has booked, ";"-separated,
                                    // e.g. 232;2321;2323; (trailing ";" dropped). Stored
                                    // as a ","-joined string - kept identical to upstream.
                                    const groups = value_str.split(";");
                                    if (groups[groups.length - 1] === "") {
                                        groups.pop();
                                    }
                                    groups_str = groups.join(",");
                                    console.log("Groups: " + groups_str);
                                    break;
                                }
                                case "F=": {

                                    alt_press_ = +value_str;
                                    console.log("Alt Press: " + alt_press_);
                                    break;
                                }
                                
                            }
                        }

                        if (bat_str === "0") bat_str = "N.A.";

                        //console.log("Pos Msg Battery: " + bat_str);

                    }
                    
                    // check for valid lat lon value
                    if (lat_degree_final !== 0.0 && lon_degree_final !== 0.0) {

                        //add update pos in DB
                        const newPosDB: PosType = {
                            timestamp:now_timestamp,
                            callSign: from_callsign_,
                            lat: lat_degree_final,
                            lon: lon_degree_final,
                            alt: alt_nr_meter,
                            bat: bat_str,
                            hw: hw_str,
                            pressure: pressure_,
                            temperature: temperature_,
                            humidity: humidity_,
                            qnh: qnh_,
                            comment: aprs_cmt,
                            temp_2: temp_out_,
                            gas_res: gas_res_,
                            co2: co2_,
                            alt_press: alt_press_,
                            hops: node_hops,
                            via: node_via,
                            groups: groups_str
                        }

                        // drop the redundant origin (= from-call, already shown) from
                        // the via path, so the log lists only the relaying hops
                        const posViaHops = via_str.split(" > ").slice(1).join(" > ").trim();
                        LogS.log(0, `Pos Msg from ${from_callsign_}${posViaHops ? " via " + posViaHops : " (direct)"}: Lat ${lat_degree_final} Lon ${lon_degree_final} Alt ${alt_nr_meter}m`);
                        // count position reports per node (runtime)
                        NodeRuntimeService.incPos(from_callsign_);
                        // D4: the same beacon seen as a RATE - how much of what this node
                        // sends actually reaches us. The interval is estimated per node (see
                        // LinkRateService): the 30-min default is not what a smart-beaconing
                        // or moving node really does, and where the spacing scatters no
                        // percentage is shown at all.
                        LinkRateService.notePos(from_callsign_, now_timestamp, node_call_ref.current);
                        // app-wide receive stats: positions are HF-only (never gatewayed),
                        // so only direct vs. relayed; own beacons excluded in the service
                        StatsService.countPos(from_callsign_, node_hops, node_call_ref.current);
                        // this sender just beaconed a position on HF -> it's confirmed
                        // local; ratchet its earlier 'solid' messages to 'dim' (covers
                        // direct positions too, where there is no relay path)
                        DatabaseService.ratchetGlobeToLocal([from_callsign_]);
                        // booked groups for the Mheard list / map overlay (runtime store,
                        // seeded from the DB on start like hops/path)
                        if (groups_str !== "") NodeRuntimeService.setGroups(from_callsign_, groups_str);
                        // neighbour count from the position N field (2nd source; the display
                        // takes the max of this and the mheard NCNT)
                        if (ncnt_ > 0) {
                            NodeRuntimeService.setNcnt(from_callsign_, ncnt_);
                            // D1b: this is the node's own upper bound for how many stations
                            // it hears - the number the observed senders are held against
                            GatewayInference.noteAdvertised(from_callsign_, ncnt_, Date.now());
                        }
                        return (newPosDB);

                    } else {
                        LogS.log(1, "Discarding Pos Msg! Lat or Long not provided.")
                    }
                }

                // acknowledge from node for txtmsg - sends back msgID
                // we have two ack states. 1 -> ack from node | 2 -> ack from gateway
                if (msg_type === 0x41){
                    console.log("Txt Msg Acknowledge from node, frame len: " + msg_len);

                    const ack_state = msg.getUint8(6);
                    console.log("Ack State: " + ack_state);

                    // optional attribution (fw 4.41a+): byte 7 = length of the acking
                    // callsign, bytes 8.. = call. Old frames stop after byte 6.
                    let ack_call = "";
                    if (msg_len > 7) {
                        const ack_call_len = msg.getUint8(7);
                        if (ack_call_len > 0 && msg_len >= 8 + ack_call_len) {
                            const ack_call_arr: number[] = [];
                            for (let i = 0; i < ack_call_len; i++) {
                                ack_call_arr[i] = msg.getUint8(8 + i);
                            }
                            ack_call = convBARRtoStr(ack_call_arr);
                            console.log("Ack Call decoded: " + ack_call);
                        } else if (ack_call_len > 0) {
                            LogS.log(1, `Ack frame too short for claimed call length: msg_len=${msg_len}, ack_call_len=${ack_call_len}`);
                        }
                    }

                    // Handle Acknowledge of Text Msg
                    DatabaseService.ackTxtMsg(msgID, ack_state, ack_call);
                    // ... and count it for MY STATS, along the same two states the chat
                    // icons show. Every ACK the app sees belongs to one of our own messages:
                    // the firmware only forwards it when it matches our own transmission.
                    StatsService.countAck(ack_state);
                }

                break;
            }

            case 0x80: {

                //console.log("OLD Config Msg received");

                /*
                LENGTH 2B - FLAG 1B - LENCALL 1B - Callsign - LAT 8B(Double) - LON 8B(Double) - ALT 4B(INT) - 1B SSID_Length - Wifi_SSID - 1B Wifi_PWD - Wifi_PWD 
                - 1B APRS_PRIM_SEC - 1B APRS_SYMBOL - 4B SettingsMask - 1B HW-ID - 1B MOD-ID - 1B FW_Version - 1B Comment Length - Comment - 4B Settingsbyte2 - 0x00
                */

                break;
            }

            

            // Data Message from Node
            /**
             * GPS Data
             * DG{"TYP":"G","LAT":48.23804855,"LON":16.31670952,"ALT":244,"SAT":0,"SFIX":false,"HDOP":0,"RATE":1200,"NEXT":1049,"DIST":0,
             * "DIRn":0,"DIRo":0,"DATE":"2024-01-28 19:50:21"}
             * 
             * WX Data
             * DW{"TYP":"W","TEMP":21.5437355,"TOUT":19.9375,"HUM":52.65787888,"PRES":1007.27002,"QNH":1036.137817,"ALT":49,"GAS":41.37799835,"CO2":0}
             * 
             * Info Data:
             * DI{"TYP":"I","FWVER":"C 4.29 d","CALL":"OE1KFR-2","ID":3215539008,"HWID":10,"MAXV":4.239999771,"ATXT":"","BLE":"short","BATP":0,"BATV":1.86}
             * 
             */


            case 0x44:  {
                // if a message starts with P or W we got gps info or wx info from node
                console.log("Data Msg received");

                // print the whole message
                let msg_text = "";

                // GPSData, WxData, InfoData Message from Node "G", "W", "I"
                const msg_type = String.fromCharCode(msg.getUint8(1));

                // get the message from dataview as string
                let txt_arr: number[] = [];

                for (let i = 0; i < msg_len; i++) {
                    //read till 0x00 byte in APRS msg
                    if (msg.getUint8(i) === 0) break;
                    txt_arr[i] = msg.getUint8(i);
                }

                let msg_text_ = convBARRtoStr(txt_arr);
                // convert to string
                console.log("Data Msg: " + msg_text_);

                let json_str = "";

                // remove the Data Identifier Byte
                json_str = msg_text_.slice(1, msg_text_.length);


                //console.log("JSON String: " + json_str);

                switch (msg_type){

                    case "{": {

                        if (!json_str.endsWith("}")) {
                            LogS.log(0, "ERROR: JSON String does not end with }");
                            console.log("JSON String: " + json_str);
                            return;
                        }

                        console.log("Json Data received!");
                        /**{"TYP":"SE","BME":false,"BMP":false,"680":true,"811":false,"LPS33":false,"OW":false,"OWPIN":4} */
                        
                        // There should always be a field "TYP" which gives us the type of the json data
                        let json_raw: unknown;
                        try {
                            json_raw = JSON.parse(json_str);
                        } catch (e) {
                            LogS.log(1, "ERROR: JSON parse failed: " + e + " - " + json_str);
                            return;
                        }
                        if (json_raw === null || typeof json_raw !== "object" || Array.isArray(json_raw)) {
                            LogS.log(1, "ERROR: JSON is not an object: " + json_str);
                            return;
                        }

                        // fields the firmware left out (or sent with a wrong type) get the store default,
                        // so no page reads undefined (e.g. a missing QNH crashed the Info page)
                        const normalized = normalizeNodeJson(json_raw as Record<string, unknown>);
                        if (normalized.fixed.length > 0) {
                            LogS.log(1, "JSON " + String(normalized.data.TYP) + " incomplete, defaults used for: " + normalized.fixed.join(", "));
                        }
                        // eslint-disable-next-line @typescript-eslint/no-explicit-any
                        const json_data: any = normalized.data;

                        const json_type = json_data.TYP;
                        console.log("Json Type: " + json_type);

                        switch (json_type) {

                            case "G": {

                                LogS.log(0, "GPS Data received!");
                                const gps_data: GpsData = json_data;

                                // PRINT ALL GPS DATA
                                const lat = gps_data.LAT;
                                console.log("Lat: " + lat);
                                const lon = gps_data.LON;
                                console.log("Lon: " + lon);
                                const alt = gps_data.ALT;
                                console.log("Alt: " + alt);
                                const sat = gps_data.SAT;
                                console.log("Sat: " + sat);
                                const sfix = gps_data.SFIX;
                                console.log("Sfix: " + sfix);
                                let DateTime_gps = gps_data.DATE;
                                console.log("DateTime: " + DateTime_gps);
                                //const utc_offset = gps_data.UTCOFF;
                                //console.log("UTC Offset: " + utc_offset);

                                // set the position in the references
                                /*latitude_ref.current = lat;
                                longitude_ref.current = lon;
                                altitude_ref.current = alt;*/


                                // set the static config object
                                ConfigObject.setOwnPosition(gps_data);

                                // update config store
                                ConfigStore.update(s => {
                                    s.config.lat = +gps_data.LAT.toFixed(POS_DECIMALS);
                                    s.config.lon = +gps_data.LON.toFixed(POS_DECIMALS);
                                    s.config.alt = gps_data.ALT;
                                });

                                //update own position in the positions DB
                                console.log("MHANDLER: Update Own Position in DB Callsign: " + node_call_ref.current)
                                let db_pos = null;
                                db_pos = await DatabaseService.getPos(node_call_ref.current).then((pos: PosType | null) => {
                                    if (pos !== null && pos !== undefined) {
                                        console.log("MHANDLER: Own Position found in DB: " + JSON.stringify(pos));
                                        return pos;
                                    } else {
                                        console.log("MHandler: Own Position not found in DB! Adding Raw Position!")
                                        const newOwnPos: PosType = {
                                            timestamp: now_timestamp,
                                            callSign: node_call_ref.current,
                                            lat: +gps_data.LAT.toFixed(POS_DECIMALS),
                                            lon: +gps_data.LON.toFixed(POS_DECIMALS),
                                            alt: gps_data.ALT,
                                            bat: "0",
                                            hw: "0",
                                            pressure: 0,
                                            temperature: 0,
                                            humidity: 0,
                                            qnh: 0,
                                            comment: " ",
                                            temp_2: 0,
                                            co2: 0,
                                            alt_press: 0,
                                            gas_res: 0
                                        }
                                        return newOwnPos;
                                    }
                                });
                                
                                const curr_call = ConfigObject.getConf().CALL;

                                if(db_pos !== null && db_pos !== undefined && curr_call !== "" && curr_call !== "XX0XXX-00"){
                                    console.log("MHANDLER: Update Position in DB");
                                    db_pos.lat = +gps_data.LAT.toFixed(POS_DECIMALS);
                                    db_pos.lon = +gps_data.LON.toFixed(POS_DECIMALS);
                                    db_pos.alt = gps_data.ALT;

                                    await DatabaseService.writePos(db_pos);
                                }

                                GpsDataStore.update(s => {
                                    s.gpsData = gps_data;
                                });

                                break;
                            }

                            case "W": {

                                LogS.log(0, "WX Data received!");
                                const wx_data: WxData = json_data;

                                const temp = wx_data.TEMP;
                                console.log("Temp: " + temp);
                                console.log("TOUT: " + wx_data.TOUT);
                                console.log("HUM: " + wx_data.HUM);
                                console.log("PRES: " + wx_data.PRES);
                                console.log("QNH: " + wx_data.QNH); 

                                WxDataStore.update(s => {
                                    s.wxData = wx_data;
                                });

                                // update wxdata in own position in db -> needed by the map
                                console.log("MHANDLER: Update Own Position WX Measurements in DB Callsign: " + node_call_ref.current);
                                let db_pos = null;
                                db_pos = await DatabaseService.getPos(node_call_ref.current).then((pos: PosType | null) => {
                                    if (pos !== null && pos !== undefined) {
                                        console.log("MHANDLER: Own Position found in DB: " + JSON.stringify(pos));
                                        pos.temperature = +wx_data.TEMP.toFixed(1);
                                        pos.humidity = +wx_data.HUM.toFixed(1);
                                        pos.pressure = +wx_data.PRES.toFixed(2);
                                        pos.qnh = +wx_data.QNH.toFixed(2);
                                        pos.alt_press = +wx_data.ALT.toFixed(0);
                                        pos.gas_res = +wx_data.GAS.toFixed(1);
                                        pos.co2 = +wx_data.CO2.toFixed(1);
                                        return pos;
                                    }
                                });

                                if(db_pos !== null && db_pos !== undefined){
                                    console.log("MHANDLER: Update Position in DB");
                                    await DatabaseService.writePos(db_pos);
                                }

                                break;
                            }

                            case "I": {

                                LogS.log(0, "NodeInfo Data received!");
                                const info_data: InfoData = json_data;

                                // update infodata in ConfigObject
                                // needed for connect Page
                                ConfigObject.setConf(info_data);

                                // update Node Info Store
                                NodeInfoStore.update(s => {
                                    s.infoData = info_data;
                                });

                                const callsign = info_data.CALL;
                                LogS.log(0, "Node Callsign: " + callsign);
                                // update callsign ref
                                node_call_ref.current = callsign;
                                // persist own call so housekeeping can tell my DMs from
                                // overheard ones on the next app start (before connect)
                                if (callsign && callsign !== "XX0XXX-00") {
                                    DatabaseService.setPref('ownCall', callsign);
                                }

                                // show set baseconfig alert on unset node
                                if (callsign === "" || callsign === "XX0XXX-00") {
                                    console.log("Mhandler - Callsign not set!");
                                    //redirect to settings tab
                                    ShouldConfStore.update(s => {
                                        s.shouldConf = true;
                                    });
                                }

                                const fw_vers = info_data.FWVER;
                                console.log("FW Version: " + fw_vers);

                                // ID is currently not used
                                const id = info_data.ID;
                                console.log("ID: " + id);

                                const ble_short_long = info_data.BLE;
                                console.log("BLE short/long: " + ble_short_long);

                                const hw_id = info_data.HWID;
                                console.log("HW ID: " + hw_id);

                                const max_v = info_data.MAXV;
                                console.log("Max Voltage: " + max_v);

                                const batt_perc = info_data.BATP;
                                console.log("Battery Percentage: " + batt_perc);
                                const batt_volt = +info_data.BATV.toFixed(2);
                                console.log("Battery Voltage: " + batt_volt);

                                // update config store
                                ConfigStore.update(s => {
                                    s.config.callSign = callsign;
                                    s.config.fw_ver = fw_vers;
                                    s.config.hw = hwtable[hw_id];
                                    s.config.bat_perc = batt_perc;
                                    s.config.bat_volt = batt_volt;
                                });

                                break;

                            }

                            case "IS1": {
                                // {"TYP":"IS1","BDATE":"20260925-110603"}
                                LogS.log(0, "NodeInfo S1 Data received!");

                                const info_data_s1:InfoDataS1 = json_data;
                                console.log("Build Date: " + (info_data_s1.BDATE ?? ""));

                                NodeInfoStoreS1.update(s => {
                                    s.infoDataS1 = info_data_s1;
                                });

                                break;
                            }

                            case "IS2": {
                                // {"TYP":"IS2","CHG":"charging","CHGMA":312}
                                LogS.log(0, "NodeInfo S2 Data received!");

                                const info_data_s2:InfoDataS2 = json_data;
                                console.log("Charge state: " + (info_data_s2.CHG ?? "") + " " + (info_data_s2.CHGMA ?? ""));

                                NodeInfoStoreS2.update(s => {
                                    s.infoDataS2 = info_data_s2;
                                });

                                break;
                            }

                            case "SE": {
                                LogS.log(0, "Sensor Settings received!");

                                const sensor_settings:SensorSettings = json_data;
                                console.log("Sensor Settings: " + JSON.stringify(sensor_settings));

                                console.log("BME680: " + sensor_settings[680]);
                                console.log("BMP280: " + sensor_settings.BMP);
                                console.log("BME280: " + sensor_settings.BME);
                                console.log("Onewire: " + sensor_settings.OW);
                                console.log("Onewire Pin: " + sensor_settings.OWPIN);
                                console.log("LPS33: " + sensor_settings.LPS33);
                                console.log("MCU811: " + sensor_settings[811]);

                                // update config store
                                ConfigStore.update(s => {
                                    s.config.onewire_pin = sensor_settings.OWPIN;
                                    s.config.onewire_on = sensor_settings.OW;
                                    s.config.lps33_on = sensor_settings.LPS33;
                                    s.config.bme680_on = sensor_settings[680];
                                    s.config.mcu811_on = sensor_settings[811];
                                    s.config.bme_on = sensor_settings.BME;
                                    s.config.bmp_on = sensor_settings.BMP;
                                });

                                SensorSettingsStore.update(s => {
                                    s.sensorSettings = sensor_settings;
                                });


                                break;
                            }

                            case "SW": {
                                LogS.log(0, "Wifi Settings received!");
                                //{"TYP":"SW", "SSID":"string up to 30 chars?", "IP":"192.168.1.123", "GW":"192.168.1.1", "DNS":"192.168.1.1", "SUB":"255.255.255.0"}

                                const wifi_settings:WifiSettings = json_data;

                                console.log("Wifi SSID: " + wifi_settings.SSID);
                                console.log("Wifi IP: " + wifi_settings.IP);
                                console.log("Wifi GW: " + wifi_settings.GW);
                                console.log("Wifi DNS: " + wifi_settings.DNS);
                                console.log("Wifi SUB: " + wifi_settings.SUB);
                                console.log("Wifi AP: " + wifi_settings.AP);

                                // update config store
                                WifiSettingsStore.update(s => {
                                    s.wifiSettings = wifi_settings;
                                });

                                ConfigStore.update(s => {
                                    s.config.wifi_ssid = wifi_settings.SSID;
                                });

                                break;
                            }

                            case "S2": {
                                LogS.log(0, "Wifi Settings 2 received!");
                                /**
                                    TYP: string,
                                    OWNIP: string,
                                    OWNGW: string,
                                    OWNMS: string,
                                    OWNDNS: string,
                                    EUDP: boolean,
                                    EUDPIP: string,
                                    TXPOW: number
                                */
                                const wifi_settings_2:WifiSettings2 = json_data;
                                
                                console.log("Wifi Own IP: " + wifi_settings_2.OWNIP);
                                console.log("Wifi Own GW: " + wifi_settings_2.OWNGW);
                                console.log("Wifi Own MS: " + wifi_settings_2.OWNMS);
                                console.log("Wifi Own DNS: " + wifi_settings_2.OWNDNS);
                                console.log("Wifi EUDP: " + wifi_settings_2.EUDP);
                                console.log("Wifi EUDP IP: " + wifi_settings_2.EUDPIP);
                                console.log("Wifi TX Power: " + wifi_settings_2.TXPOW);

                                // update wifi settings 2 store
                                WifiSettingsStore2.update(s => {
                                    s.wifiSettings2 = wifi_settings_2;
                                });
                                break;
                            }

                            case "SN": {
                                //{"TYP":"SN","GW":false,"DISP":true,"BTN":false,"MSH":true,"GPS":false,"TRACK":false,"UTCOF":28.2730,"TXP":22,
                                //"MQRG":433.175,"MSF":11,"MCR":6,"MBW":250,"GWNPOS":false}

                                LogS.log(0, "Node Settings received!");

                                const node_settings:NodeSettings = json_data;

                                console.log("GW: " + node_settings.GW);
                                console.log("WS: " + node_settings.WS);
                                console.log("DISP: " + node_settings.DISP);
                                console.log("BTN: " + node_settings.BTN);
                                console.log("MSH: " + node_settings.MSH);
                                console.log("GPS: " + node_settings.GPS);
                                console.log("TRACK: " + node_settings.TRACK);
                                console.log("UTCOF: " + node_settings.UTCOF.toFixed(1));
                                console.log("TXP: " + node_settings.TXP);
                                console.log("MQRG: " + node_settings.MQRG);
                                console.log("MSF: " + node_settings.MSF);
                                console.log("GWNPOS: " + node_settings.GWNPOS);

                                // update config store
                                ConfigStore.update(s => {
                                    s.config.gw_on = node_settings.GW;
                                    s.config.display_off = node_settings.DISP;
                                    s.config.button_on = node_settings.BTN;
                                    s.config.mesh_on = node_settings.MSH;
                                    s.config.gps_on = node_settings.GPS;
                                    s.config.track_on = node_settings.TRACK;
                                    s.config.node_utc_offset = +node_settings.UTCOF.toFixed(1);
                                    s.config.tx_pwr = node_settings.TXP;
                                    s.config.frequency = +node_settings.MQRG.toFixed(3);
                                });

                                // update nodesettings store
                                NodeSettingsStore.update(s => {
                                    s.nodeSettings = node_settings;
                                });

                                break;
                            }

                            case "SN1": {
                                //{"TYP":"SN1","VIA":true,"VIACALL":"OE1KFR-12","WSPWD":"","ASYM":false,"TZ":"CET-1CEST,M3.5.0,M10.5.0/3"}
                                LogS.log(0, "Node Settings S1 received!");

                                const node_settings_s1:NodeSettingsS1 = json_data;

                                console.log("VIA: " + node_settings_s1.VIA);
                                console.log("VIACALL: " + node_settings_s1.VIACALL);

                                // update nodesettings S1 store
                                NodeSettingsStoreS1.update(s => {
                                    s.nodeSettingsS1 = node_settings_s1;
                                });

                                break;
                            }

                            case "SN2": {
                                //{"TYP":"SN2","GWS":"","BLED":true,"CHGLED":true,"BLEDS":false,"NCON":false,"KISS":0,"BEEP":false}
                                // comes right after SN1, its keys are merged into the SN and SN1 stores
                                LogS.log(0, "Node Settings S2 received!");

                                const parts = splitSn2(json_data as NodeSettingsS2);

                                NodeSettingsStore.update(s => {
                                    Object.assign(s.nodeSettings, parts.sn);
                                });
                                NodeSettingsStoreS1.update(s => {
                                    Object.assign(s.nodeSettingsS1, parts.s1);
                                });

                                break;
                            }

                            case "SA": {
                                //{"TYP":"SA","ATXT":"none","SYMID":"/","SYMCD":"#"}
                                LogS.log(0, "APRS Settings received!");

                                const aprs_settings:AprsSettings = json_data;

                                console.log("APRS Comment: " + aprs_settings.ATXT);
                                console.log("APRS Symbol ID: " + aprs_settings.SYMID);
                                console.log("APRS Symbol Char: " + aprs_settings.SYMCD);
                                console.log("APRS Name: " + aprs_settings.NAME);

                                // get the symbol name from the symbol char
                                let aprs_symbol_name = "";
                                //get aprs symbol name
                                if (aprs_settings.SYMID === "/" || aprs_settings.SYMID === "\\") {
                                    aprs_pri_symbols.forEach(element => {
                                        if (element.s_char.includes(aprs_settings.SYMCD) && element.s_group === aprs_settings.SYMID) {
                                            aprs_symbol_name = element.s_name
                                        }
                                    });
                                }

                                if(aprs_symbol_name === ""){
                                    console.log("APRS Symbol not found in Symbol Table!");
                                    aprs_symbol_name = aprs_settings.SYMCD;
                                }

                                console.log("APRS Sym Name: " + aprs_symbol_name);

                                // update config store
                                ConfigStore.update(s => {
                                    s.config.aprs_pri_sec = aprs_settings.SYMID;
                                    s.config.aprs_symbol = aprs_symbol_name;
                                });

                                // update aprs comment store
                                /*AprsCmtStore.update(s => {
                                    s.aprsCmt = aprs_settings.ATXT;
                                });*/

                                // update aprs settings store
                                AprsSettingsStore.update(s => {
                                    s.aprsSettings = aprs_settings;
                                });

                                break;
                            }

                            case "MH": {
                                // D{"TYP":"MH","CALL":"OE1KFR-2","DATE":"2023-01-01","TIME":"00:00:41","PLT":33,"HW":10,"MOD":3,"RSSI":-44,"SNR":6}
                                // Newer firmware (origin/dev) omits unknown fields and appends AGE,HM,ROLE,EX,NB,GW,VIA.
                                console.log("Mheard received!");

                                const mheard:Mheard = json_data;

                                console.log("Mheard Call: " + mheard.CALL);

                                if (mheard.CALL === "XX0XXX-00") break;

                                if (node_call_ref.current === "") {
                                    console.log("MHANDLER: Node Call not set yet!");
                                    break;
                                }

                                if(mheard.CALL === node_call_ref.current){
                                    console.log("MHANDLER: Warning! Mheard Call is own Node Call!");
                                    break;
                                }

                                // tolerate missing fields (older/newer firmware). DIST stays numeric (-1 when unknown).
                                const mh_rssi = typeof mheard.RSSI === 'number' ? mheard.RSSI : MH_NA;
                                const mh_snr = typeof mheard.SNR === 'number' ? mheard.SNR : MH_NA;
                                const mh_dist_raw = typeof mheard.DIST === 'number' ? mheard.DIST : -1;
                                const mh_pl = typeof mheard.PL === 'number' ? mheard.PL : 0;
                                const mh_mesh = typeof mheard.MESH === 'number' ? mheard.MESH : 0;
                                const mh_ncnt = typeof mheard.NCNT === 'number' ? mheard.NCNT : 0;
                                const mh_hm = typeof mheard.HM === 'number' ? mheard.HM : MH_NA;
                                const mh_gw = typeof mheard.GW === 'number' ? mheard.GW : 0;
                                const mh_role = typeof mheard.ROLE === 'string' ? mheard.ROLE : "";
                                const mh_ex = typeof mheard.EX === 'number' ? mheard.EX : 0;
                                const mh_nb = typeof mheard.NB === 'number' ? mheard.NB : 0;
                                const mh_age = typeof mheard.AGE === 'number' ? mheard.AGE : undefined;
                                const mh_via = typeof mheard.VIA === 'number' ? mheard.VIA : undefined;

                                // D1b: same self-reported neighbour count, second source
                                // (the Mheard list our own node keeps about this station)
                                if (mh_ncnt > 0)
                                    GatewayInference.noteAdvertised(mheard.CALL, mh_ncnt, now_timestamp);

                                // D3: HEY is the one beacon with a FIXED interval (15 min),
                                // which is what makes it the clean link measure - see
                                // LinkRateService. It never reaches the app as a packet, but
                                // the firmware writes an Mheard record for EVERY RF reception
                                // and names the packet type there: PLT 64 = '@' = HEY, plus the
                                // path length that tells whether this node sent the beacon
                                // itself or forwarded a foreign one - which of 0 or 1 the
                                // firmware calls "own" is LEARNED from the traffic rather than
                                // assumed, see LinkRateService.calibrate.
                                // We take the NODE's timestamp, not our receive
                                // time: the mheard list is re-sent in bulk on a connect, and
                                // only the node's own stamps put those records back where they
                                // belong. An implausible clock is skipped rather than mixed in
                                // - two clocks in one series would invent gaps.
                                if (mheard.PLT === 64 && typeof mheard.PL === "number") {
                                    const hey_ts = Date.parse((mheard.DATE || "") + "T" + (mheard.TIME || ""));
                                    if (isAfter(hey_ts, new Date(2024,1,1)) && isBefore(hey_ts, now_timestamp + 86400000))
                                        LinkRateService.noteHey(mheard.CALL, hey_ts,
                                            mheard.PL, node_call_ref.current);
                                }

                                const new_mheard:MheardType = {
                                    mh_timestamp:now_timestamp,
                                    mh_nodecall:node_call_ref.current,
                                    mh_callSign:mheard.CALL,
                                    mh_date:mheard.DATE ?? "",
                                    mh_time:mheard.TIME ?? "",
                                    mh_rssi:mh_rssi,
                                    mh_snr:mh_snr,
                                    mh_hw:hwtable[mheard.HW] ?? "",
                                    mh_distance:+mh_dist_raw.toFixed(2),
                                    mh_pl:mh_pl,
                                    mh_mesh:mh_mesh,
                                    mh_ncnt:mh_ncnt,
                                    mh_hm:mh_hm,
                                    mh_gw:mh_gw,
                                    mh_role:mh_role,
                                    mh_ex:mh_ex,
                                    mh_nb:mh_nb,
                                    mh_age:mh_age,
                                    mh_via:mh_via
                                }

                                return (new_mheard);
                            }

                            case "S1": {
                                LogS.log(0, "Sensor Settings S1 received!");
                                // update the SensorSettingsS1Store with the new settings

                                const sensor_settings_s1:SensorSettingsS1 = json_data;
                                console.log("Sensor Settings S1: " + JSON.stringify(sensor_settings_s1));
                                console.log("INA226: " + sensor_settings_s1.INA226);
                                console.log("SHUNT: " + sensor_settings_s1.SHUNT);
                                console.log("IMAX: " + sensor_settings_s1.IMAX);
                                console.log("SAMP: " + sensor_settings_s1.SAMP);

                                SensorSettingsS1Store.update(s => {
                                    s.sensorSettingsS1 = sensor_settings_s1;
                                });
                                break;
                            }

                            case "AL": {
                                // answer to --applink [on|off]: {"TYP":"AL","ON":0|1,"IP":"..","PORT":8002,"PW":0|1,"SES":0|1}
                                // fork has no LAN transport path; only record the status and the two SW flags,
                                // which are the parts the existing settings interfaces already carry.
                                const al = parseAlJson(json_data as Record<string, unknown>);
                                LogS.log(0, "AppLink status received: " + JSON.stringify(json_data));
                                if (al) {
                                    WifiSettingsStore.update(s => {
                                        s.alStatus = al;
                                        s.wifiSettings.AL = al.on ? 1 : 0;
                                        s.wifiSettings.ALPW = al.pw ? 1 : 0;
                                    });
                                }
                                break;
                            }

                            case "CONFFIN": {
                                LogS.log(0, "Config Finished received!");
                                // set the config finished flag in the store
                                BleConfigFinish.update(s => {
                                    s.BleConfFin = Date.now();
                                });
                                
                                break;
                            }
                        }
                        break;
                    }
                }
                break;
            }
            default:
                LogS.log(1, "Msg Flag did not match!");
        }
    }

    

    //process altitude and bat strings 
    const convertAlt = (alt_str: string):number => {
        //console.log("Altitude String: " + alt_str);
        let alt_nr_meter = +alt_str * 0.3048;
        alt_nr_meter = Math.round(alt_nr_meter);
        //console.log("Pos Msg Alt Meter: " + alt_nr_meter);
        return alt_nr_meter;
    }


    // convert string to ascii (number) array for sending to node
    const convSTRtoARR = (str:string): number[] => {
        let ascii_arr: number[] = [];
        for (let i = 0; i < str.length; i++) {
            ascii_arr[i] = str.charCodeAt(i);
        }
        return ascii_arr;
    }


    // convert byte array to string
    const convBARRtoStr = (arr: number[]): string => {
        let str = String.fromCharCode.apply(null, arr);
        const arr_len = arr.length;
        // bad design to copy the array. change the number arrays above to Uint8array
        let textbuff = new Uint8Array(arr_len);

        for(let i=0; i<arr_len; i++){
            textbuff[i] = arr[i];
        }

        const str_dec = new TextDecoder();
        const dec_txt_msg = str_dec.decode(textbuff);
        return dec_txt_msg;
    }

    // calculate the distance between two nodes if the node does not provide the distance
    const calcDistance = (pos:PosType): number => {

        // get the own position
        const own_lat = ConfigObject.getOwnPosition().LAT;
        const own_lon = ConfigObject.getOwnPosition().LON;

        if (own_lat === 0 || own_lon === 0) {
            console.log("MHANDLER: Own Position not set!");
            return 0;
        }

        return distanceKm(pos.lat, pos.lon, own_lat, own_lon);
    }

    return {
        parseMsg,
        convSTRtoARR,
        convBARRtoStr
    }
}