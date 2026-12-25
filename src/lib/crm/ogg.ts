// O Chrome grava a voz em WebM e o WhatsApp só reconhece mensagem de voz em
// OGG. O som é o mesmo (Opus) nos dois: aqui ele só troca de embalagem, sem
// perder qualidade e sem precisar de programa nenhum no servidor.

const CRC = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index << 24;
  for (let bit = 0; bit < 8; bit++) value = value & 0x80000000 ? (value << 1) ^ 0x04c11db7 : value << 1;
  return value >>> 0;
});
function crc(bytes: Uint8Array): number {
  let value = 0;
  for (const byte of bytes) value = ((value << 8) ^ CRC[((value >>> 24) ^ byte) & 255]) >>> 0;
  return value;
}

/** Número de tamanho variável do WebM. `mask` tira o bit que marca o tamanho. */
function vint(data: Uint8Array, at: number, mask: boolean): { value: number; size: number; unknown: boolean } | null {
  const first = data[at];
  if (!first) return null;
  const size = Math.clz32(first) - 23;
  if (at + size > data.length) return null;
  let value = mask ? first & (0xff >> size) : first;
  let ones = (first & (0xff >> size)) === 0xff >> size;
  for (let index = 1; index < size; index++) { value = value * 256 + data[at + index]; ones &&= data[at + index] === 0xff; }
  return { value, size, unknown: mask && ones };
}
const PARENTS = new Set([0x18538067 /* Segment */, 0x1f43b675 /* Cluster */, 0x1654ae6b /* Tracks */, 0xae /* TrackEntry */, 0xa0 /* BlockGroup */]);
const CODEC = 0x63a2, SIMPLE_BLOCK = 0xa3, BLOCK = 0xa1;

export function readWebm(data: Uint8Array): { head: Uint8Array | null; packets: Uint8Array[] } {
  let head: Uint8Array | null = null;
  const packets: Uint8Array[] = [];
  for (let at = 0; at < data.length;) {
    const id = vint(data, at, false);
    const length = id && vint(data, at + id.size, true);
    if (!id || !length) break;
    const start = at + id.size + length.size;
    // Quem contém outros é só atravessado: o gravador nem sempre diz o tamanho.
    if (PARENTS.has(id.value)) { at = start; continue; }
    if (length.unknown) break;
    const body = data.subarray(start, Math.min(start + length.value, data.length));
    if (id.value === CODEC) head = body;
    if (id.value === SIMPLE_BLOCK || id.value === BLOCK) {
      const track = vint(body, 0, true);
      // Depois da trilha: dois bytes de tempo e um de marcas. Bloco com vários
      // sons juntos não aparece em gravação de microfone.
      if (track && !(body[track.size + 2] & 0x06)) packets.push(body.subarray(track.size + 3));
    }
    at = start + length.value;
  }
  return { head, packets };
}

/** Quantas amostras (a 48 kHz) há no pacote, pelo primeiro byte dele. */
export function opusSamples(packet: Uint8Array): number {
  const config = packet[0] >> 3;
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
  const code = packet[0] & 3;
  return frame * (code === 0 ? 1 : code === 3 ? (packet[1] ?? 0) & 63 : 2);
}

function page(packets: Uint8Array[], granule: number, sequence: number, flags: number, serial: number): Uint8Array {
  const lacing = packets.flatMap((packet) => [...Array(Math.floor(packet.length / 255)).fill(255), packet.length % 255]);
  const bytes = new Uint8Array(27 + lacing.length + packets.reduce((total, packet) => total + packet.length, 0));
  const view = new DataView(bytes.buffer);
  bytes.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
  view.setBigUint64(6, BigInt(granule), true);
  view.setUint32(14, serial, true);
  view.setUint32(18, sequence, true);
  bytes[26] = lacing.length;
  bytes.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const packet of packets) { bytes.set(packet, at); at += packet.length; }
  view.setUint32(22, crc(bytes), true);
  return bytes;
}

/** Nulo quando o arquivo não é um WebM com Opus. */
export function webmToOgg(data: Uint8Array, serial = 0x56697a75): Uint8Array<ArrayBuffer> | null {
  const { head, packets } = readWebm(data);
  const sounds = packets.filter((packet) => packet.length);
  if (!sounds.length || !head || String.fromCharCode(...head.subarray(0, 8)) !== "OpusHead") return null;
  const name = new TextEncoder().encode("Vizantu");
  const tags = new Uint8Array(16 + name.length);
  tags.set(new TextEncoder().encode("OpusTags"));
  tags[8] = name.length;
  tags.set(name, 12);
  const pages = [page([head], 0, 0, 2, serial), page([tags], 0, 1, 0, serial)];
  let granule = head[10] | (head[11] << 8);
  let group: Uint8Array[] = [];
  let slots = 0;
  sounds.forEach((packet, index) => {
    group.push(packet);
    slots += Math.floor(packet.length / 255) + 1;
    granule += opusSamples(packet);
    const last = index === sounds.length - 1;
    // Cerca de um segundo por página, sem passar das 255 divisões do formato.
    if (last || group.length >= 50 || slots > 240) {
      pages.push(page(group, granule, pages.length, last ? 4 : 0, serial));
      group = []; slots = 0;
    }
  });
  const result = new Uint8Array(pages.reduce((total, item) => total + item.length, 0));
  pages.reduce((at, item) => { result.set(item, at); return at + item.length; }, 0);
  return result;
}
