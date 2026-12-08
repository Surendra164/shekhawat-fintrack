export function toSafeExpense(expense) {
  return {
    id: expense._id.toString(),
    user: expense.user.toString(),
    title: expense.title,
    category: expense.category,
    amount: expense.amount,
    expenseDate: expense.expenseDate,
    description: expense.description,
    vendor: expense.vendor,
    paymentMethod: expense.paymentMethod,
    receiptNumber: expense.receiptNumber,
    billImage: expense.billImage || null,
    status: expense.status,
    managerComment: expense.managerComment,
    reviewedBy: expense.reviewedBy?.toString() || null,
    reviewedAt: expense.reviewedAt || null,
    createdAt: expense.createdAt,
    updatedAt: expense.updatedAt
  };
}
