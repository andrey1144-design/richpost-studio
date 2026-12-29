export type Btn = { id: string; text: string; type: 'url' | 'mention' | 'copy' | 'swap' | 'next' | 'post'; value: string; row: number; style?: '' | 'primary' | 'success' | 'danger' };
export type Post = { id?: string; title: string; text: string; image: string; channel: string; buttons: Btn[]; messageId?: number; article?: boolean; under?: boolean; center?: boolean };
