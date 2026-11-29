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
import { documentTypeByDoctype } from '../../lib/selectors';
import { useApp } from '../../state/AppContext';
import type { DocumentInput } from '../../types/api';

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
  plusOthTax: number;
  minusOthTax: number;
}

interface AutoRefs {
  rutRef: boolean;
  tdRef: boolean;
  folioRef: boolean;
}

type AmountKey = 'net' | 'exempt' | 'vatRec' | 'vatNoRec' | 'plusOthTax' | 'minusOthTax';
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

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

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
    plusOthTax: 0,
    minusOthTax: 0,
  }));
  const [autoRefs, setAutoRefs] = useState<AutoRefs>({ rutRef: true, tdRef: true, folioRef: true });

  if (!snapshot) return <p className="p-6 text-sm text-slate-500">Cargando…</p>;

  const computedTotal = round2(
    form.net + form.exempt + form.vatRec + form.vatNoRec + form.plusOthTax - form.minusOthTax,
  );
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
      net: round2(form.net),
      exempt: round2(form.exempt),
      vatRec: round2(form.vatRec),
      vatNoRec: round2(form.vatNoRec),
      plusOthTax: round2(form.plusOthTax),
      minusOthTax: round2(form.minusOthTax),
      total: computedTotal,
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
    { key: 'plusOthTax', label: 'Otros impuestos (+)' },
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
                    step="0.01"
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
                  step="0.01"
                  readOnly
                  value={computedTotal}
                  className={`${inputClass} cursor-not-allowed bg-gray-50 text-right font-mono font-bold`}
                />
              </Field>
            </div>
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
