/** Общие цифры карточки тренера берём из того же снимка, что и её шапка.
 * Отдельный кеш обзора может пережить несколько списаний и сбой сети. */
export function trainerOverview(data, client, clients = []) {
  if (!client || !data || data.row !== client.row) return data;
  const price = client.price;
  const paidTrainingsLeft = price > 0 ? Math.floor(client.balance / price) : null;
  const freeTrainingsLeft = Number(client.splitOf ? client.splitFreeTrainingsLeft : client.freeCount)
    || Number(data.freeTrainingsLeft) || 0;
  const trainingsLeft = freeTrainingsLeft > 0
    ? Math.max(0, paidTrainingsLeft || 0) + freeTrainingsLeft
    : paidTrainingsLeft;
  let payer = data.payer;
  if (client.splitOf) {
    payer = { ...payer, name: client.splitPayerName, balance: client.splitBalance,
      trainingsLeft: (client.splitTrainingsLeft === null ? 0 : Math.max(0, client.splitTrainingsLeft))
        + freeTrainingsLeft,
      freeTrainingsLeft,
      split: true };
  } else if (!client.payer) {
    payer = null;
  } else {
    const paying = clients.find((c) => c.name === client.payer);
    if (paying) {
      const paid = price > 0 ? Math.floor(paying.balance / price) : null;
      payer = { name: paying.name, balance: paying.balance,
        trainingsLeft: freeTrainingsLeft > 0 ? Math.max(0, paid || 0) + freeTrainingsLeft : paid,
        freeTrainingsLeft };
    }
  }
  const left = payer ? payer.trainingsLeft : trainingsLeft;
  const perWeek = data.packageEnding?.perWeek;
  return {
    ...data, balance: client.balance, price, trainingsLeft, freeTrainingsLeft, payer,
    trainingsThisMonth: client.trainings,
    lastTrainingDate: client.lastTrainingDate,
    nextTrainingDate: client.splitOf && 'splitBooking' in data ? data.nextTrainingDate : client.nextTrainingDate,
    // Онлайн-ведение (FT-530) — из той же строки списка, что и шапка
    online: client.online ? { until: client.onlineUntil || null } : null,
    // У онлайн-клиента пакета занятий нет — и предупреждать не о чем
    packageEnding: { ...data.packageEnding, known: !client.online && left !== null && left !== undefined,
      left, paid: Math.max(0, (payer ? payer.trainingsLeft : trainingsLeft) - freeTrainingsLeft),
      free: freeTrainingsLeft, soon: left > 0 && left <= perWeek, out: left !== null && left <= 0 },
  };
}
