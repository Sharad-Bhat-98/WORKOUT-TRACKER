import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import dayjs from 'dayjs';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const convertToLocalTime = (datetime: string) => dayjs(datetime).format('YYYY-MM-DD HH:mm');

export const convertToDate = (datetime: string) => dayjs(datetime).format('MM-DD');
