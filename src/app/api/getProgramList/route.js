import axios from "axios";
import { isValidChannel } from "../../utilities/Routes";

async function POST(req)
{
    let body;
    try { body = await req.json(); }
    catch { body = {}; }

    const { channel, segment } = body ?? {};

    // `channel` and `segment` are placed into the RTHK URL below, so only accept real values
    if (!isValidChannel(channel) || !Number.isInteger(segment) || segment < 1 || segment > 50)
    {
        return new Response(
            JSON.stringify({ error: 'Invalid channel or segment' }),
            { status: 400, headers: { "Content-Type": "application/json" } }
        );
    }

    const timestamp = new Date().getTime();
    const rthkUrl = `https://www.rthk.hk/archive/archive_channel/${channel}_latest/${segment}?_t=${timestamp}`;

    const result = await axios.get(rthkUrl);

    return new Response(
        JSON.stringify({ result: result?.data?.programmes?.programme }),
        {
            status: 200,
            headers: { "Content-Type": "application/json" },
        }
    );
}


export { POST }
