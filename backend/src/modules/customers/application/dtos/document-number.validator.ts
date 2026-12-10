import {
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

/**
 * RUC de 11 dígitos para empresas; para personas, DNI de 8 dígitos o carné de
 * extranjería / pasaporte de 9 a 12 caracteres.
 * (Dos @ValidateIf en la misma propiedad anulaban toda la validación.)
 */
@ValidatorConstraint({ name: 'documentNumber' })
export class DocumentNumberConstraint implements ValidatorConstraintInterface {
  validate(value: unknown, args: ValidationArguments) {
    if (typeof value !== 'string') return false;
    const { type } = args.object as { type?: string };
    const ruc = /^(10|15|17|20)\d{9}$/;
    const person = /^(\d{8}|[A-Za-z0-9]{9,12})$/;
    if (type === 'BUSINESS') return ruc.test(value);
    if (type === 'NATURAL') return person.test(value);
    return ruc.test(value) || person.test(value);
  }

  defaultMessage() {
    return 'Documento inválido: RUC de 11 dígitos para empresa; DNI de 8 dígitos o carné de 9 a 12 caracteres para persona.';
  }
}
