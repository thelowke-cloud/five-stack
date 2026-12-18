// Recurring characters. Each has a monogram colour and a consistent voice.
export interface Character { id: string; name: string; color: string; role: string; voice: string }
export const CHARACTERS: Record<string, Character> = {
  rivalOwner: { id: 'rivalOwner', name: 'Ilse Brandt', color: '#E6A1FF', role: 'Owner of the rival org', voice: 'Polite, cold, keeps score.' },
  reporter: { id: 'reporter', name: 'Teodor Pell', color: '#7FB3FF', role: 'Writes the ladder recap nobody asked for', voice: 'Dry, precise, enjoys a collapse.' },
  admin: { id: 'admin', name: 'Hanne Strand', color: '#A3ACB8', role: 'Tournament admin', voice: 'Procedural. Has seen every excuse.' },
  landlord: { id: 'landlord', name: 'Ruben Marsh', color: '#E8C6A0', role: 'Owns the bootcamp house', voice: 'Wants the rent. Hates the noise.' },
  agent: { id: 'agent', name: 'Petra Kowal', color: '#5FD3C6', role: 'Player agent', voice: 'Everything is negotiable, especially loyalty.' },
  mum: { id: 'mum', name: 'Mum', color: '#FFB86B', role: 'Your mother', voice: 'Proud, worried, asks about school.' },
  physio: { id: 'physio', name: 'Oona Rasku', color: '#9AD86B', role: 'Sports physio', voice: 'Clinical. Has seen your wrists and is not impressed.' },
  caster: { id: 'caster', name: 'Bastien Ferrand', color: '#FF9EC2', role: 'Ladder caster', voice: 'Loud, warm, gets every name slightly wrong.' },
  bank: { id: 'bank', name: 'Leda Navarro', color: '#B8C4D6', role: 'The org\'s bank manager', voice: 'Patient until the numbers are not.' },
};
