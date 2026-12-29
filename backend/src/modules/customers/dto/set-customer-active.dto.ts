import { IsBoolean } from 'class-validator';

export class SetCustomerActiveDto {
  @IsBoolean()
  isActive: boolean;
}
