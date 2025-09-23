
export class WebsocketPayload {
    public type:string;
    public body:string;

    private constructor(type:string, body:string){
        this.type = type;
        this.body = body;
    }

    static Parse(raw:string){
        const payload = JSON.parse(raw)
        return new WebsocketPayload(payload?.type, payload?.body);
    }
}