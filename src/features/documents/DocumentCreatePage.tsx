import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  CardBody,
  CardHeader,
  Field,
  FormActions,
  NumberField,
  PageHeader,
  Select,
  inputClass,
} from '../../components';
import { currentYear, today, yearOptions } from '../../lib/format';
import {
  COMMON_TAX_CODES,
  COMMON_TAX_RATES,
  resolveTaxPatternAccount,
  taxRateBpFromText,
} from '../../lib/otherTaxes';
import { activeOwner, documentTypeByDoctype } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { DocumentInput } from '../../types/api';

interface TaxRow {
  code: string;
  rate: string;
  amount: number;
}

interface FormState {
  monthRegister: string;
  yearRegister: string;
  typeVc: 'V' | 'C';
  rut: string;
  entityName: string;
  documentTypeId: string;
  documentTypeName: string;
  folio: string;
  date: string;
  rutRef: string;
  folioRef: string;
  tdRef: string;
  dateCentralize: string;
  net: number;
  exempt: number;
  vatRec: number;
  vatNoRec: number;
  minusOthTax: number;
  otherTaxes: TaxRow[];
}

interface AutoRefs {
  rutRef: boolean;
  tdRef: boolean;
  folioRef: boolean;
}

type AmountKey = 'net' | 'exempt' | 'vatRec' | 'vatNoRec' | 'minusOthTax';
type TextFieldKey =
  | 'monthRegister'
  | 'yearRegister'
  | 'rut'
  | 'entityName'
  | 'documentTypeId'
  | 'documentTypeName'
  | 'folio'
  | 'date'
  | 'rutRef'
  | 'folioRef'
  | 'tdRef'
  | 'dateCentralize';

function applyReferences(form: FormState, auto: AutoRefs): FormState {
  const next = { ...form };
  const withReferences = next.documentTypeId === '33' || next.documentTypeId === '34';
  if (withReferences) {
    if (auto.rutRef && next.rut.trim()) next.rutRef = next.rut.trim();
    if (auto.tdRef) next.tdRef = next.documentTypeId;
    if (auto.folioRef && next.folio.trim()) next.folioRef = next.folio.trim();
    return next;
  }
  if (auto.rutRef) next.rutRef = '';
  if (auto.tdRef) next.tdRef = '';
  if (auto.folioRef) next.folioRef = '';
  return next;
}

export function DocumentCreatePage() {
  const { snapshot, run, busy, flash } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState<FormState>(() => ({
    monthRegister: String(new Date().getMonth() + 1),
    yearRegister: String(snapshot?.settings.workingYear ?? currentYear()),
    typeVc: 'V',
    rut: '',
    entityName: '',
    documentTypeId: '',
    documentTypeName: '',
    folio: '',
    date: today(),
    rutRef: '',
    folioRef: '',
    tdRef: '',
    dateCentralize: today(),
    net: 0,
    exempt: 0,
    vatRec: 0,
    vatNoRec: 0,
    minusOthTax: 0,
    otherTaxes: [],
  }));
  const [autoRefs, setAutoRefs] = useState<AutoRefs>({ rutRef: true, tdRef: true, folioRef: true });

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const owner = activeOwner(snapshot);
  const taxPatterns = (snapshot.taxPatterns ?? []).filter((pattern) => owner && pattern.ownerId === owner.id);
  const taxTotal = form.otherTaxes.reduce((sum, row) => sum + row.amount, 0);
  const computedTotal = form.net + form.exempt + form.vatRec + form.vatNoRec + taxTotal - form.minusOthTax;
  const years = yearOptions(Math.min(snapshot.settings.workingYear, currentYear()), currentYear() + 1);
  const documentTypes = [...snapshot.documentTypes].sort((left, right) => left.doctype - right.doctype);

  const updateText = (key: TextFieldKey, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const updateAmount = (key: AmountKey, value: number) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleRut = (value: string) => {
    setForm((current) => {
      const base = { ...current, rut: value };
      const entity = snapshot.entities.find((item) => item.rut === value.trim());
      return applyReferences(entity ? { ...base, entityName: entity.name } : base, autoRefs);
    });
  };

  const handleDocumentTypeId = (value: string) => {
    const nextAuto: AutoRefs = value === '33' || value === '34'
      ? autoRefs
      : { rutRef: true, tdRef: true, folioRef: true };
    setAutoRefs(nextAuto);
    setForm((current) => {
      const type = documentTypeByDoctype(snapshot, Number(value));
      const base = {
        ...current,
        documentTypeId: value,
        documentTypeName: type ? type.name : current.documentTypeName,
      };
      return applyReferences(base, nextAuto);
    });
  };

  const handleFolio = (value: string) => {
    setForm((current) => applyReferences({ ...current, folio: value }, autoRefs));
  };

  const updateTaxRow = (index: number, patch: Partial<TaxRow>) => {
    setForm((current) => ({
      ...current,
      otherTaxes: current.otherTaxes.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    }));
  };

  const addTaxRow = () => {
    setForm((current) => ({ ...current, otherTaxes: [...current.otherTaxes, { code: '', rate: '', amount: 0 }] }));
  };

  const removeTaxRow = (index: number) => {
    setForm((current) => ({ ...current, otherTaxes: current.otherTaxes.filter((_row, position) => position !== index) }));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const payload: DocumentInput = {
      monthRegister: Number(form.monthRegister),
      yearRegister: Number(form.yearRegister),
      typeVc: form.typeVc,
      rut: form.rut.trim(),
      entityName: form.entityName.trim(),
      documentTypeId: Number(form.documentTypeId),
      documentTypeName: form.documentTypeName.trim() || undefined,
      folio: Number(form.folio),
      date: form.date,
      rutRef: form.rutRef.trim() || null,
      folioRef: form.folioRef.trim() ? Number(form.folioRef) : null,
      tdRef: form.tdRef.trim() ? Number(form.tdRef) : null,
      dateCentralize: form.dateCentralize || null,
      net: form.net,
      exempt: form.exempt,
      vatRec: form.vatRec,
      vatNoRec: form.vatNoRec,
      plusOthTax: taxTotal,
      minusOthTax: form.minusOthTax,
      total: computedTotal,
      otherTaxes: form.otherTaxes
        .filter((row) => row.code.trim() !== '' || row.amount !== 0)
        .map((row) => ({
          code: row.code.trim(),
          rate: row.rate.trim() === '' ? null : row.rate.trim(),
          amount: row.amount,
        })),
    };
    void run('createDocument', payload)
      .then(() => {
        flash('success', 'Documento creado correctamente.');
        navigate('/vc-documents/pendientes');
      })
      .catch(() => {});
  };

  const amountFields: Array<{ key: AmountKey; label: string }> = [
    { key: 'net', label: 'Neto' },
    { key: 'exempt', label: 'Exento' },
    { key: 'vatRec', label: 'IVA recuperable' },
    { key: 'vatNoRec', label: 'IVA no recuperable' },
    { key: 'minusOthTax', label: 'Impuestos retenidos (-)' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PageHeader
        title="Ingresar documento V/C"
        subtitle="Registro manual de documentos de venta o compra"
        backHref="/ingress/manual"
        backLabel="Volver al ingreso"
      />
      <form onSubmit={handleSubmit}>
        <Card className="mb-4">
          <CardHeader title="1. Datos de registro" />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Mes de registro" htmlFor="monthRegister" required>
                <input
                  id="monthRegister"
                  name="monthRegister"
                  type="number"
                  min={1}
                  max={12}
                  required
                  value={form.monthRegister}
                  onChange={(event) => updateText('monthRegister', event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Año de registro" htmlFor="yearRegister" required>
                <Select
                  name="yearRegister"
                  options={years}
                  value={form.yearRegister}
                  onValueChange={(value) => updateText('yearRegister', value)}
                />
              </Field>
              <Field label="Tipo de documento" htmlFor="typeVc" required>
                <Select
                  name="typeVc"
                  options={[
                    { value: 'V', label: 'Venta' },
                    { value: 'C', label: 'Compra' },
                  ]}
                  value={form.typeVc}
                  onValueChange={(value) =>
                    setForm((current) => ({ ...current, typeVc: value === 'C' ? 'C' : 'V' }))
                  }
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader title="2. Detalles del documento" />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="RUT"
                htmlFor="rut"
                hint={snapshot.entities.some((item) => item.rut === form.rut.trim()) ? 'Entidad existente' : undefined}
                required
              >
                <input
                  id="rut"
                  name="rut"
                  type="text"
                  maxLength={10}
                  required
                  placeholder="Ej: 12345678-9"
                  value={form.rut}
                  onChange={(event) => handleRut(event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Nombre o razón social" htmlFor="entityName" required>
                <input
                  id="entityName"
                  name="entityName"
                  type="text"
                  maxLength={100}
                  required
                  value={form.entityName}
                  onChange={(event) => updateText('entityName', event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Código de tipo de documento" htmlFor="documentTypeId" required>
                <input
                  id="documentTypeId"
                  name="documentTypeId"
                  type="number"
                  min={1}
                  required
                  placeholder="Ej: 33"
                  value={form.documentTypeId}
                  onChange={(event) => handleDocumentTypeId(event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Nombre del tipo de documento" htmlFor="documentTypeName" required>
                <input
                  id="documentTypeName"
                  name="documentTypeName"
                  type="text"
                  required
                  list="document-type-names"
                  value={form.documentTypeName}
                  onChange={(event) => updateText('documentTypeName', event.currentTarget.value)}
                  className={inputClass}
                />
                <datalist id="document-type-names">
                  {documentTypes.map((type) => (
                    <option key={type.id} value={type.name} />
                  ))}
                </datalist>
              </Field>
              <Field label="Folio" htmlFor="folio" required>
                <input
                  id="folio"
                  name="folio"
                  type="number"
                  min={1}
                  required
                  value={form.folio}
                  onChange={(event) => handleFolio(event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
              <Field label="Fecha del documento" htmlFor="date" required>
                <input
                  id="date"
                  name="date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(event) => updateText('date', event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader title="3. Referencias" />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="RUT de referencia" htmlFor="rutRef">
                <input
                  id="rutRef"
                  name="rutRef"
                  type="text"
                  maxLength={10}
                  value={form.rutRef}
                  onChange={(event) => {
                    setAutoRefs((current) => ({ ...current, rutRef: false }));
                    updateText('rutRef', event.currentTarget.value);
                  }}
                  className={inputClass}
                />
              </Field>
              <Field label="Folio de referencia" htmlFor="folioRef">
                <input
                  id="folioRef"
                  name="folioRef"
                  type="number"
                  min={1}
                  value={form.folioRef}
                  onChange={(event) => {
                    setAutoRefs((current) => ({ ...current, folioRef: false }));
                    updateText('folioRef', event.currentTarget.value);
                  }}
                  className={inputClass}
                />
              </Field>
              <Field label="Tipo de documento de referencia" htmlFor="tdRef">
                <input
                  id="tdRef"
                  name="tdRef"
                  type="text"
                  maxLength={2}
                  value={form.tdRef}
                  onChange={(event) => {
                    setAutoRefs((current) => ({ ...current, tdRef: false }));
                    updateText('tdRef', event.currentTarget.value);
                  }}
                  className={inputClass}
                />
              </Field>
              <Field label="Fecha de centralización" htmlFor="dateCentralize">
                <input
                  id="dateCentralize"
                  name="dateCentralize"
                  type="date"
                  value={form.dateCentralize}
                  onChange={(event) => updateText('dateCentralize', event.currentTarget.value)}
                  className={inputClass}
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader title="4. Montos" />
          <CardBody>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {amountFields.map((field) => (
                <Field key={field.key} label={field.label} htmlFor={field.key}>
                  <NumberField
                    id={field.key}
                    name={field.key}
                    step="1"
                    min={0}
                    value={form[field.key]}
                    onValueChange={(value) => updateAmount(field.key, value)}
                    className="text-right font-mono"
                  />
                </Field>
              ))}
              <Field label="Total calculado" htmlFor="total">
                <input
                  id="total"
                  name="total"
                  type="number"
                  step="1"
                  readOnly
                  value={computedTotal}
                  className={`${inputClass} cursor-not-allowed bg-gray-50 text-right font-mono font-bold`}
                />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader
            title="5. Otros impuestos"
            actions={
              <button
                type="button"
                onClick={addTaxRow}
                className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                + Agregar impuesto
              </button>
            }
          />
          <CardBody>
            <p className="mb-3 text-xs text-slate-500">
              Agrega cada impuesto adicional con su código, tasa y monto. El total de otros impuestos se calcula automáticamente.
            </p>
            {form.otherTaxes.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">
                No hay impuestos adicionales. Usa el botón Agregar impuesto si el documento los incluye.
              </p>
            ) : (
              <div className="space-y-3">
                {form.otherTaxes.map((row, index) => {
                  const rateBp = taxRateBpFromText(row.rate) ?? -1;
                  const suggested = resolveTaxPatternAccount(taxPatterns, row.code.trim(), form.typeVc, rateBp);
                  return (
                    <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <Field label={`Código impuesto ${index + 1}`} htmlFor={`tax-code-${index}`}>
                          <input
                            id={`tax-code-${index}`}
                            type="text"
                            list="other-tax-codes"
                            value={row.code}
                            placeholder="Ej: 24"
                            className={inputClass}
                            onChange={(event) => updateTaxRow(index, { code: event.currentTarget.value })}
                          />
                        </Field>
                        <Field label="Tasa (%)" htmlFor={`tax-rate-${index}`}>
                          <input
                            id={`tax-rate-${index}`}
                            type="text"
                            inputMode="decimal"
                            list="other-tax-rates"
                            value={row.rate}
                            placeholder="Ej: 31,5"
                            className={inputClass}
                            onChange={(event) => updateTaxRow(index, { rate: event.currentTarget.value })}
                          />
                        </Field>
                        <Field label="Monto" htmlFor={`tax-amount-${index}`}>
                          <NumberField
                            id={`tax-amount-${index}`}
                            name={`tax-amount-${index}`}
                            step="1"
                            min={0}
                            value={row.amount}
                            onValueChange={(value) => updateTaxRow(index, { amount: value })}
                            className="text-right font-mono"
                          />
                        </Field>
                        <div className="flex items-end justify-between gap-2">
                          <div className="pb-2 text-xs">
                            <span className="font-semibold text-slate-500">Cuenta sugerida: </span>
                            {row.code.trim() === '' ? (
                              <span className="text-slate-400">Ingresa un código</span>
                            ) : suggested ? (
                              <span className="font-mono font-semibold text-emerald-700">{suggested}</span>
                            ) : (
                              <span className="text-amber-700">Sin patrón configurado</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => removeTaxRow(index)}
                            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <span className="font-semibold text-slate-600">Total otros impuestos:</span>
              <span className="font-mono font-bold text-slate-900">{taxTotal}</span>
            </div>
            <datalist id="other-tax-codes">
              {COMMON_TAX_CODES.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </datalist>
            <datalist id="other-tax-rates">
              {COMMON_TAX_RATES.map((rate) => (
                <option key={rate} value={rate} />
              ))}
            </datalist>
          </CardBody>
        </Card>

        <FormActions
          saving={busy}
          saveLabel="Guardar documento"
          cancelLabel="Cancelar"
          onCancel={() => navigate('/ingress/manual')}
        />
      </form>
    </div>
  );
}
