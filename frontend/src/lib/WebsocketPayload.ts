
export class WebsocketPayload {
    public type:string;
    public body:string;

    constructor(type:string, body:string){
        this.type = type;
        this.body = body;
    }

    /**
     * Converts this websocket payload into a JSON string as per the agreed-upon
     * scheme for websockets
     * @returns 
     */
    encode(): string {
        const toEncode = {
            type: this.type,
            body: this.body
        };

        return JSON.stringify(toEncode);
    }

    static Parse(raw:string){
        const payload = JSON.parse(raw)
        return new WebsocketPayload(payload?.type, payload?.body);
    }
}