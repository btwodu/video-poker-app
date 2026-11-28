/**
 * Floor list of slot games. A title is registered only when it has a cited
 * entry rule the app can turn into a play / pass verdict.
 */
import buffaloLinkConfig from '../data/slots/buffalo-link.json';
import scarabConfig from '../data/slots/scarab.json';
import mealTicketConfig from '../data/slots/piggies-meal-ticket.json';
import hogWildConfig from '../data/slots/piggies-hog-wild.json';
import { buffaloLink } from './buffaloLink';
import { scarab } from './scarab';
import { hogWild, mealTicket } from './piggies';
import type { SlotConfig, SlotModule } from './types';

export const SLOT_GAMES = [buffaloLinkConfig, scarabConfig, mealTicketConfig, hogWildConfig] as unknown as SlotConfig[];

const MODULES: Record<string, SlotModule> = {
  'buffalo-link': buffaloLink,
  scarab,
  'piggies-meal-ticket': mealTicket,
  'piggies-hog-wild': hogWild,
};

export const slotModule = (config: SlotConfig): SlotModule => MODULES[config.id];
