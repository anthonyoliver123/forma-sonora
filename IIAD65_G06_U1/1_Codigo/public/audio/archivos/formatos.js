import { limit } from "../../matematicas/sonido/muestras.js";

const maxSeconds = 15;

function readWav(buffer) {
  const view = new DataView(buffer);
  const tag = offset => String.fromCharCode(...new Uint8Array(buffer, offset, 4));
  if (view.byteLength < 12 || tag(0) !== "RIFF" || tag(8) !== "WAVE") {
    throw new Error("El archivo no es un WAV RIFF válido.");
  }
  const end = view.getUint32(4, true) + 8;
  if (end > view.byteLength || end < 12) throw new Error("El archivo WAV está incompleto.");
  let format;
  let data;
  for (let offset = 12; offset + 8 <= end;) {
    const type = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (start + size > end) throw new Error("El archivo WAV está incompleto.");
    if (type === "fmt " && size >= 16 && !format) {
      const code = view.getUint16(start, true);
      const extensiblePcm = code === 65534 && size >= 40 && view.getUint16(start + 16, true) >= 22 &&
        Array.from(new Uint8Array(buffer, start + 24, 16)).join() === "1,0,0,0,0,0,16,0,128,0,0,170,0,56,155,113";
      format = {
        pcm: code === 1 || extensiblePcm,
        channels: view.getUint16(start + 2, true),
        rate: view.getUint32(start + 4, true),
        align: view.getUint16(start + 12, true),
        bits: view.getUint16(start + 14, true)
      };
    }
    if (type === "data" && !data) data = { start, size };
    offset = start + size + (size % 2);
  }
  if (!format || !data) throw new Error("El archivo WAV no contiene un formato o audio válido.");
  const { pcm, channels, rate, align, bits } = format;
  if (!pcm || channels !== 1 || ![8, 16, 24, 32].includes(bits) || align !== bits / 8) {
    const error = new Error("Usa un WAV PCM mono de 8, 16, 24 o 32 bits.");
    error.nativeDecode = true;
    throw error;
  }
  if (rate < 8000 || rate > 96000) {
    const error = new Error("Usa una frecuencia de muestreo de 8 a 96 kHz.");
    error.nativeDecode = true;
    throw error;
  }
  if (data.size % align) throw new Error("El archivo WAV contiene una muestra incompleta.");
  const count = data.size / align;
  if (!count) throw new Error("El archivo WAV no tiene muestras.");
  if (count / rate > maxSeconds) throw new Error("El WAV puede durar como máximo 15 segundos.");
  const samples = new Float32Array(count);
  for (let i = 0, p = data.start; i < count; i++, p += align) {
    switch (bits) {
      case 8: samples[i] = (view.getUint8(p) - 128) / 128; break;
      case 16: samples[i] = view.getInt16(p, true) / 32768; break;
      case 24: samples[i] = ((view.getInt8(p + 2) << 16) | (view.getUint8(p + 1) << 8) | view.getUint8(p)) / 8388608; break;
      case 32: samples[i] = view.getInt32(p, true) / 2147483648; break;
    }
  }
  return { samples, rate };
}

function fromDecoded(decoded) {
  if(!decoded || typeof decoded.getChannelData!=="function")throw new Error("El archivo no contiene audio válido.");
  const rate=decoded.sampleRate,count=decoded.length,channels=decoded.numberOfChannels;
  if (!Number.isFinite(rate) || rate < 8000 || rate > 96000 || !Number.isInteger(count) || count < 1 || !Number.isInteger(channels) || channels < 1 || channels > 32) throw new Error("El archivo no contiene audio válido.");
  if (count/rate > maxSeconds) throw new Error("El audio puede durar como máximo 15 segundos. Selecciona un archivo más corto.");
  const data=Array.from({length:channels},(_,i)=>decoded.getChannelData(i));
  if(data.some(channel=>channel.length!==count))throw new Error("Los canales del archivo están incompletos.");
  const samples=new Float32Array(count);
  let importClipped=0;
  for(let i=0;i<count;i++){
    let sum=0;
    for(const channel of data){if(!Number.isFinite(channel[i]))throw new Error("El archivo contiene muestras inválidas.");sum+=channel[i];}
    const value=sum/channels;
    samples[i]=Math.max(-1,Math.min(1,value));
    if(value < -1 || value > 1)importClipped++;
  }
  return {samples,rate,channels,importClipped,nativeDecoded:true};
}

async function readAudio(buffer,decode) {
  if(!buffer.byteLength)throw new Error("El archivo está vacío.");
  const bytes=new Uint8Array(buffer);
  const wave=bytes.length>=12 && bytes[0]===82 && bytes[1]===73 && bytes[2]===70 && bytes[3]===70 && bytes[8]===87 && bytes[9]===65 && bytes[10]===86 && bytes[11]===69;
  if(wave){
    try{return {...readWav(buffer),channels:1,importClipped:0,nativeDecoded:false};}
    catch(error){if(!error.nativeDecode)throw error;}
  }
  let decoded;
  try{decoded=await decode(buffer.slice(0));}
  catch{throw new Error("El navegador no pudo leer este audio. El formato o códec puede no ser compatible, o el archivo estar dañado. Prueba con WAV PCM o MP3.");}
  return fromDecoded(decoded);
}

function writeWav(samples, rate) {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  for (const [offset, value] of [[0, "RIFF"], [8, "WAVE"], [12, "fmt "], [36, "data"]]) {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  }
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, Math.min(32767, Math.round(limit(samples[i]) * 32768)), true);
  }
  return buffer;
}

export { maxSeconds, readAudio, readWav, fromDecoded, writeWav };
