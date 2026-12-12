# E1ectr0 Console

Мобильная веб-панель для консольных стримеров. Проект находится в стадии beta.

## Запуск
```bash
npm install
npm run dev
```

## Сборка
```bash
npm run build
```

## Уже работает
- Адаптивная панель управления.
- Twitch OAuth-подключение.
- Получение сообщений Twitch через EventSub.
- Анимированные уведомления о сообщениях чата.
- Настройки уведомлений и сохранение темы/звука.
- Темы Neon Gaming, Minimal Dark и Emerald Forest.
- История обновлений.

## В разработке
- Интеграция DonationAlerts и реальные события донатов.
- Автоматическое переподключение Twitch EventSub и постоянная история сообщений.
- Дополнительные темы и оформление оверлеев.
- Финальная проверка безопасности и подготовка публичного релиза.

Секреты OAuth, токены и пароли должны храниться только в защищённых переменных backend, не в GitHub.


## Deployment

- Canonical production hosting: the existing Layero projects `e1ectr0-console` (frontend) and `e1ectr0-console-api` (API).
- The Netlify project with the same name is a legacy duplicate; new Netlify builds are intentionally skipped to avoid spending its exhausted build credits.
- Do not create additional hosting projects for this repository without an explicit migration plan.
