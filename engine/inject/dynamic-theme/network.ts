// Gloam: replaces the upstream file. One request, one reply, no retained resolvers.
interface FetchRequest {
    url: string;
    responseType: 'data-url' | 'text';
    mimeType?: string;
    origin: string;
}

export async function bgFetch(request: FetchRequest): Promise<string> {
    const reply = await (globalThis as any).browser.runtime.sendMessage({t: 'fetch', ...request});
    if (!reply || typeof reply.data !== 'string') {
        throw new Error(reply?.error ?? 'No reply from background');
    }
    return reply.data;
}
