import { IsString, IsNotEmpty, Matches } from 'class-validator';

export class ResetPasswordDto {
    @IsString()
    @IsNotEmpty({ message: 'El token es obligatorio' })
    token!: string;

    @IsString()
    @Matches(/^(?=.*[A-Za-z])(?=.*\d).{10,72}$/, { message: 'La contraseña debe tener entre 10 y 72 caracteres, con al menos una letra y un número' })
    newPassword!: string;
}