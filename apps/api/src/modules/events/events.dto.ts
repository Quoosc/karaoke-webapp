import { IsString, Matches } from 'class-validator';
export class EventCursorDto {
  @IsString() @Matches(/^[0-9]+$/) lastSeenSequence!: string;
}
