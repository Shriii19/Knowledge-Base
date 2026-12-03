import { AppWindow, Cloud, Cpu, Folder, Headset, Monitor, Network, Printer, Shield, UserRound } from 'lucide-react';

export const categoryIcons = {
  'app-window': AppWindow, cloud: Cloud, cpu: Cpu, folder: Folder, headset: Headset,
  monitor: Monitor, network: Network, printer: Printer, shield: Shield, user: UserRound
};

export default function CategoryIcon({ name }) {
  const Icon = categoryIcons[name] || Folder;
  return <span className={`guide-icon guide-icon--${name || 'folder'}`}><Icon size={21} aria-hidden="true" /></span>;
}
