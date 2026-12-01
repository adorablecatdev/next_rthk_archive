export const CHANNELS = [
    { id: 'radio1', name: '第一台' },
    { id: 'radio2', name: '第二台' },
    { id: 'radio3', name: '第三台' },
    { id: 'radio4', name: '第四台' },
    { id: 'radio5', name: '第五台' },
];

export function getChannelName(id) {
    return CHANNELS.find((channel) => channel.id === id)?.name ?? id;
}
