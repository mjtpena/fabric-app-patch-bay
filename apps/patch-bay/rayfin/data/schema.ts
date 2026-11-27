import { AppMarker } from './AppMarker.js';
import { OrderAttribution } from './OrderAttribution.js';
import { Partner } from './Partner.js';
import { Person } from './Person.js';
import { Touch } from './Touch.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  Partner: Partner;
  Touch: Touch;
  OrderAttribution: OrderAttribution;
};

export const schema = [Person, AppMarker, Partner, Touch, OrderAttribution];
