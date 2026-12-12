import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class AddCartItemDto {
  @IsString()
  @MinLength(1)
  productId!: string;

  @IsString()
  @MinLength(1)
  sku!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number;

  /**
   * The name, date or words the maker puts on it (G4, 2026-12-13). Only a
   * personalisable listing takes it, up to the maker's limit
   * (`CartService.addItem`); 200 is the hard ceiling for any listing.
   */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  personalisation?: string;
}
