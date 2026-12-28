export type Btn = { id: string; text: string; type: 'url' | 'mention' | 'copy' | 'swap' | 'next'; value: string; row: number };
export type Post = { id?: string; title: string; text: string; image: string; channel: string; buttons: Btn[]; messageId?: number; hasMedia?: boolean };
