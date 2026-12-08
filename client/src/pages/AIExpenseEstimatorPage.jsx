import { useState } from 'react';
import { Alert } from '../components/ui/Alert.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { DateInput } from '../components/ui/DateInput.jsx';
import { Icon } from '../components/ui/Icon.jsx';
import { Input } from '../components/ui/Input.jsx';
import { LoadingIndicator } from '../components/ui/LoadingIndicator.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Input.jsx';
import { createExpenseEstimate } from '../services/aiExpenseEstimateService.js';

const initialTrip = {
  originCity: '',
  destinationCity: '',
  startDate: '',
  endDate: '',
  travellers: '1',
  hotelCategory: 'Standard',
  travelMode: 'Train',
  currency: 'INR'
};

const hotelOptions = ['Budget', 'Standard', 'Premium', 'Luxury'].map((value) => ({ value, label: value }));
const travelOptions = ['Train', 'Bus', 'Flight', 'Car', 'Other'].map((value) => ({ value, label: value }));
const currencyOptions = [
  ['INR', 'Indian Rupee (INR)'], ['USD', 'US Dollar (USD)'], ['EUR', 'Euro (EUR)'],
  ['GBP', 'British Pound (GBP)'], ['AED', 'UAE Dirham (AED)'], ['AUD', 'Australian Dollar (AUD)'],
  ['CAD', 'Canadian Dollar (CAD)'], ['JPY', 'Japanese Yen (JPY)'], ['SGD', 'Singapore Dollar (SGD)']
].map(([value, label]) => ({ value, label }));

function money(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency} ${Number(value).toFixed(2)}`;
  }
}

function rangeText(range, currency) {
  return `${money(range.minimum, currency)} – ${money(range.maximum, currency)}`;
}

function validateTrip(trip) {
  const errors = {};
  const start = new Date(`${trip.startDate}T00:00:00.000Z`);
  const end = new Date(`${trip.endDate}T00:00:00.000Z`);
  const nights = (end - start) / 86_400_000;
  if (!trip.originCity.trim()) errors.originCity = 'Enter an origin city.';
  if (!trip.destinationCity.trim()) errors.destinationCity = 'Enter a destination city.';
  else if (trip.originCity.trim().toLocaleLowerCase() === trip.destinationCity.trim().toLocaleLowerCase()) errors.destinationCity = 'Destination must differ from origin.';
  if (!trip.startDate) errors.startDate = 'Choose a travel start date.';
  if (!trip.endDate) errors.endDate = 'Choose a travel end date.';
  else if (!Number.isFinite(nights) || nights < 1) errors.endDate = 'End date must be after start date.';
  else if (nights > 90) errors.endDate = 'Trips cannot exceed 90 nights.';
  if (trip.originCity.length > 80) errors.originCity = 'City must be 80 characters or fewer.';
  if (trip.destinationCity.length > 80) errors.destinationCity = 'City must be 80 characters or fewer.';
  const travellers = Number(trip.travellers);
  if (!Number.isInteger(travellers) || travellers < 1 || travellers > 20) errors.travellers = 'Enter between 1 and 20 travellers.';
  return errors;
}

function RangeValue({ label, range, currency, emphasized = false }) {
  return <div className="flex items-start justify-between gap-4 py-3">
    <span className="text-sm text-slate-600">{label}</span>
    <span className={`text-right text-sm ${emphasized ? 'font-bold text-ink' : 'font-semibold text-slate-700'}`}>
      {money(range.typical, currency)}
      <span className="mt-0.5 block text-xs font-normal text-muted">Range {rangeText(range, currency)}</span>
    </span>
  </div>;
}

function EstimateSection({ title, icon, children }) {
  return <Card className="p-5 sm:p-6">
    <div className="mb-3 flex items-center gap-3">
      <span className="grid size-10 place-items-center rounded-xl bg-blue-50 text-brand-700"><Icon name={icon} size={19}/></span>
      <h2 className="text-base font-semibold text-ink">{title}</h2>
    </div>
    <div className="divide-y divide-line">{children}</div>
  </Card>;
}

export function AIExpenseEstimatorPage() {
  const [trip, setTrip] = useState(initialTrip);
  const [fieldErrors, setFieldErrors] = useState({});
  const [estimate, setEstimate] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (event) => {
    const { name, value } = event.target;
    setTrip((current) => ({ ...current, [name]: value }));
    setFieldErrors((current) => ({ ...current, [name]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const errors = validateTrip(trip);
    setFieldErrors(errors);
    setError('');
    if (Object.keys(errors).length) return;

    setLoading(true);
    setEstimate(null);
    try {
      setEstimate(await createExpenseEstimate({ ...trip, travellers: Number(trip.travellers) }));
    } catch (requestError) {
      setError(requestError?.apiError?.message || requestError?.response?.data?.message || 'The estimate could not be generated. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return <div className="space-y-6">
    <PageHeader
      eyebrow="Planning tools"
      title="AI Expense Estimator"
      description="Plan a hotel and travel budget from your trip details. Estimates are approximate and are not live quotations."
    />

    <div className="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:items-start">
      <Card className="p-5 sm:p-7">
        <div className="mb-6">
          <p className="text-base font-semibold text-ink">Trip details</p>
          <p className="mt-1 text-sm text-muted">Only these trip details are used to create the estimate.</p>
        </div>
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input name="originCity" label="Origin city" placeholder="e.g. Jaipur" maxLength={80} value={trip.originCity} onChange={update} error={fieldErrors.originCity} required />
            <Input name="destinationCity" label="Destination city" placeholder="e.g. Mumbai" maxLength={80} value={trip.destinationCity} onChange={update} error={fieldErrors.destinationCity} required />
            <DateInput name="startDate" label="Travel start date" value={trip.startDate} onChange={update} error={fieldErrors.startDate} required />
            <DateInput name="endDate" label="Travel end date" value={trip.endDate} onChange={update} error={fieldErrors.endDate} required />
            <Input name="travellers" label="Number of travellers" type="number" min="1" max="20" step="1" value={trip.travellers} onChange={update} error={fieldErrors.travellers} required />
            <Select name="hotelCategory" label="Hotel category" options={hotelOptions} value={trip.hotelCategory} onChange={update} />
            <Select name="travelMode" label="Travel mode" options={travelOptions} value={trip.travelMode} onChange={update} />
            <Select name="currency" label="Currency" options={currencyOptions} value={trip.currency} onChange={update} />
          </div>

          {error && <Alert tone="danger" title="Estimate unavailable">{error}</Alert>}

          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-sm text-xs leading-5 text-muted">No expense will be created. You can use this estimate for planning only.</p>
            <Button type="submit" disabled={loading}>
              {loading ? 'Estimating…' : 'Estimate trip budget'}
            </Button>
          </div>
        </form>
      </Card>

      <div className="space-y-5" aria-live="polite">
        {loading && <Card className="p-6 sm:p-8"><LoadingIndicator label="Preparing your approximate budget…" /></Card>}
        {!loading && !estimate && <Card className="flex min-h-64 flex-col items-center justify-center p-7 text-center">
          <span className="grid size-14 place-items-center rounded-2xl bg-teal-50 text-accent-700"><Icon name="chart" size={24}/></span>
          <h2 className="mt-4 text-base font-semibold text-ink">Your estimate will appear here</h2>
          <p className="mt-2 max-w-sm text-sm leading-6 text-muted">Add your trip details to see approximate accommodation, transport and daily expense ranges.</p>
        </Card>}

        {estimate && <>
          <Card className="overflow-hidden">
            <div className="bg-brand-950 px-5 py-5 text-white sm:px-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-200">Approximate total budget</p>
              <p className="mt-2 text-3xl font-bold tracking-tight">{money(estimate.typicalTotal, estimate.currency)}</p>
              <p className="mt-1 text-sm text-slate-300">Typical estimate for {estimate.tripDetails.days} days · {estimate.tripDetails.travellers} traveller{estimate.tripDetails.travellers === 1 ? '' : 's'}</p>
              <p className="mt-2 text-xs text-slate-300">{estimate.tripDetails.originCity} → {estimate.tripDetails.destinationCity} · {estimate.tripDetails.hotelCategory} hotel · {estimate.tripDetails.travelMode}</p>
            </div>
            <div className="grid grid-cols-3 divide-x divide-line px-2 py-4 sm:px-4">
              {[
                ['Minimum', estimate.minimumTotal], ['Typical', estimate.typicalTotal], ['Maximum', estimate.maximumTotal]
              ].map(([label, amount]) => <div key={label} className="px-2 text-center sm:px-3">
                <p className="text-[11px] font-medium text-muted">{label}</p>
                <p className="mt-1 text-xs font-bold text-ink sm:text-sm">{money(amount, estimate.currency)}</p>
              </div>)}
            </div>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <EstimateSection title="Accommodation" icon="wallet">
              <RangeValue label="Nightly per traveller" range={estimate.accommodationEstimate.nightlyCostPerTraveller} currency={estimate.currency}/>
              <RangeValue label="Stay total" range={estimate.accommodationEstimate.totalCost} currency={estimate.currency} emphasized />
            </EstimateSection>
            <EstimateSection title="Travel" icon="chart">
              <RangeValue label="Transport total" range={estimate.transportEstimate.totalCost} currency={estimate.currency} emphasized />
              {estimate.transportEstimate.breakdown.map(({ item, cost }, index) => <RangeValue key={`${item}-${index}`} label={item} range={cost} currency={estimate.currency}/>) }
            </EstimateSection>
            <EstimateSection title="Food" icon="receipt">
              <RangeValue label="Daily per traveller" range={estimate.foodEstimate.dailyAllowancePerTraveller} currency={estimate.currency}/>
              <RangeValue label="Food total" range={estimate.foodEstimate.totalCost} currency={estimate.currency} emphasized />
            </EstimateSection>
            <EstimateSection title="Additional costs" icon="wallet">
              <RangeValue label="Local transportation" range={estimate.localTransportEstimate.totalCost} currency={estimate.currency}/>
              <RangeValue label="Miscellaneous" range={estimate.miscellaneousEstimate.totalCost} currency={estimate.currency}/>
            </EstimateSection>
          </div>

          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-semibold text-ink">Ways to save</h2>
            <ul className="mt-4 space-y-3">
              {estimate.suggestions.map((suggestion) => <li key={suggestion} className="flex gap-3 text-sm leading-6 text-slate-700"><Icon name="check" size={17} className="mt-1 shrink-0 text-success"/><span>{suggestion}</span></li>)}
            </ul>
          </Card>

          <Card className="p-5 sm:p-6">
            <h2 className="text-base font-semibold text-ink">Assumptions</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-600">
              {estimate.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}
            </ul>
            <p className="mt-5 border-t border-line pt-4 text-xs leading-5 text-muted">{estimate.disclaimer}</p>
          </Card>
        </>}
      </div>
    </div>
  </div>;
}
