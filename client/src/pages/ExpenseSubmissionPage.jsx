import { useNavigate } from 'react-router-dom';
import { createExpense } from '../services/expenseService.js';
import { Card } from '../components/ui/Card.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { ExpenseForm } from '../features/expenses/ExpenseForm.jsx';

export function ExpenseSubmissionPage() {
  const navigate = useNavigate();
  const submit = async (payload, file) => {
    const result = await createExpense(payload, file);
    navigate('/employee/expenses', {
      replace: false,
      state: {
        notice: 'Your expense was submitted successfully.',
        duplicateWarning: result?.duplicateWarning || null
      }
    });
  };

  return <div className="space-y-6">
    <PageHeader eyebrow="My expenses" title="Submit Expense" description="Enter your expense details and attach a receipt if available."/>
    <Card className="p-5 sm:p-7 lg:p-8"><ExpenseForm onSubmit={submit}/></Card>
  </div>;
}
