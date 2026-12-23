/** Changed the consent text? Set a new date here and add it to User.ConsentVersions on the server. */
export const CONSENT_VERSION = "2026-12-23";

interface Section {
  title: string;
  text?: string[];
  list?: string[];
}
type Doc = { title: string; sections: Section[] };

export const legalTexts: Record<"ru" | "en", Record<"privacy" | "consent", Doc>> = {
  ru: {
    privacy: {
      title: "Политика конфиденциальности и куки",
      sections: [
        {
          title: "Кто отвечает за данные",
          text: [
            "За данные отвечает владелец сервиса TrackFlow (оператор, по GDPR — контролёр). Связаться с ним по любому вопросу о данных можно через форму «Запрос о данных»: ссылка внизу страницы и в настройках.",
          ],
        },
        {
          title: "Какие данные и зачем",
          list: [
            "Логин и пароль — чтобы вы могли войти. Пароль хранится только в виде хеша, прочитать его нельзя.",
            "Почта — чтобы подтвердить, что она ваша, и восстановить доступ. Другим участникам не видна. Рекламу не присылаем.",
            "Фото профиля — по желанию, чтобы команда вас узнавала.",
            "То, что вы создаёте: проекты, задачи, релизы, треки, биты, посты, комментарии, лайки. Проекты видят их участники.",
            "Номер чата и язык Telegram — только если вы сами подключили бота, чтобы присылать уведомления.",
            "IP-адрес — чтобы защищать вход и регистрацию от перебора и массовых аккаунтов. В базу его не записываем, но он может оставаться в технических журналах хостинга.",
            "Дата и версия вашего согласия — чтобы подтвердить, что оно было дано.",
          ],
        },
        {
          title: "На каком основании",
          list: [
            "Для пользователей из России — ваше согласие (статья 6 закона № 152-ФЗ).",
            "Для пользователей из ЕС — исполнение договора: без логина и ваших материалов сервис не работает (статья 6(1)(b) GDPR). Защита от злоупотреблений — законный интерес (6(1)(f)). Фото и Telegram — согласие (6(1)(a)).",
            "Данные для аккаунта обязательны: без них его не создать. Фото и Telegram — по желанию.",
          ],
        },
        {
          title: "Кому передаём",
          text: ["Данные не продаём и не отдаём рекламным сетям. Их обрабатывают компании, на которых работает сервис:"],
          list: [
            "Render (США) — сервер и сайт; трафик идёт через Cloudflare (США).",
            "Neon (США) — база данных.",
            "Backblaze (США, хранилище в ЕС) — аудио и другие файлы.",
            "Brevo (Франция) — письма с кодами.",
            "Telegram — уведомления, если вы подключили бота, и доставка «Запроса о данных» владельцу сервиса.",
            "GitHub (США) — Android-приложение проверяет там обновления, GitHub видит IP-адрес.",
          ],
        },
        {
          title: "Передача за границу",
          text: [
            "База данных и серверы сервиса находятся за пределами России. Если вы в России и вам это не подходит, не регистрируйтесь.",
            "Часть этих компаний находится в США, поэтому данные могут обрабатываться вне вашей страны. Передача из ЕС опирается на стандартные договорные условия Еврокомиссии в договорах с этими компаниями. Копию условий можно получить через «Запрос о данных».",
          ],
        },
        {
          title: "Сколько храним",
          list: [
            "Данные аккаунта — пока он существует.",
            "Вход на устройстве — до 60 дней без использования.",
            "Код из письма действует 15 минут.",
            "После просьбы удалить аккаунт удаляем данные не позднее чем через 30 дней.",
          ],
        },
        {
          title: "Куки и память браузера",
          text: [
            "Мы ставим только необходимые куки. Без них нельзя остаться в аккаунте, поэтому баннера с выбором нет. Аналитики и рекламных куки у нас нет.",
          ],
          list: [
            "access_token — подтверждает вход, живёт несколько часов.",
            "refresh_token — продлевает вход, живёт до 60 дней.",
            "Память браузера (localStorage) — язык, тема, громкость, вид списков, скрытые подсказки и копия ваших задач и профиля до 7 дней, чтобы сайт открывался сразу. При выходе копия удаляется.",
          ],
        },
        {
          title: "Видео с других сайтов",
          text: [
            "В «Обучении» есть видео YouTube, Rutube и VK Видео. Картинки-превью YouTube загружаются с серверов Google, и он видит ваш IP-адрес. Плеер загружается только после нажатия на видео: тогда этот сайт может поставить свои куки по своим правилам.",
          ],
        },
        {
          title: "Ваши права",
          text: [
            "Отправьте «Запрос о данных», чтобы получить копию данных, исправить их, удалить, ограничить обработку, возразить против неё, перенести данные или отозвать согласие. Отзыв не отменяет того, что было сделано раньше. Отвечаем в течение 10 рабочих дней.",
            "Логин, почту и фото можно изменить самостоятельно в настройках, Telegram — отключить там же.",
            "Вы можете пожаловаться в надзорный орган: в России это Роскомнадзор, в ЕС — орган по защите данных вашей страны.",
            "Решений, которые автоматически влияют на ваши права, и профилирования у нас нет.",
          ],
        },
        {
          title: "Возраст",
          text: ["Сервис рассчитан на людей от 16 лет. Если вам меньше, согласие должен дать родитель или опекун."],
        },
        {
          title: "Изменения",
          text: ["Если политика изменится, здесь появится новая дата. О важных изменениях предупредим в приложении."],
        },
      ],
    },
    consent: {
      title: "Согласие на обработку персональных данных",
      sections: [
        {
          title: "Кому даю согласие",
          text: [
            "Я свободно, своей волей и в своём интересе даю согласие владельцу сервиса TrackFlow на обработку моих персональных данных.",
          ],
        },
        {
          title: "Какие данные",
          list: [
            "логин, адрес электронной почты, IP-адрес;",
            "фото профиля, если я его загружу;",
            "номер чата и язык Telegram, если я подключу бота;",
            "материалы, которые я добавляю в сервис: задачи, треки, посты, комментарии и другие.",
          ],
        },
        {
          title: "Для чего",
          list: [
            "создать аккаунт, пускать меня в него и восстанавливать доступ;",
            "дать мне и моей команде работать с проектами;",
            "присылать коды и уведомления, которые я включил(а);",
            "защищать сервис от злоупотреблений.",
          ],
        },
        {
          title: "Что можно делать с данными",
          text: [
            "Собирать, записывать, систематизировать, хранить, уточнять, использовать, передавать компаниям из списка ниже, блокировать и удалять — с помощью компьютерных программ.",
            "Я согласен(на), что данные обрабатывают Render, Cloudflare, Neon, Backblaze, Brevo и, если я подключу бота, Telegram, в том числе за границей: в США и странах ЕС. Я знаю, что база данных находится за пределами России.",
          ],
        },
        {
          title: "Срок и отзыв",
          text: [
            "Согласие действует, пока существует мой аккаунт. Отозвать его можно в любой момент через форму «Запрос о данных». После отзыва аккаунт и данные удалят не позднее чем через 30 дней: без них сервис не работает.",
          ],
        },
      ],
    },
  },
  en: {
    privacy: {
      title: "Privacy and cookie policy",
      sections: [
        {
          title: "Who is responsible for the data",
          text: ["The owner of TrackFlow is responsible for the data (the data controller). Contact them with any question about your data through the \"Data request\" form: the link is at the bottom of this page and in the settings."],
        },
        {
          title: "What data and why",
          list: [
            "Username and password: to sign you in. Only a hash of the password is stored, nobody can read it.",
            "Email: to confirm it is yours and to restore access. Other members cannot see it. We send no advertising.",
            "Profile photo: optional, so your team recognises you.",
            "What you create: projects, tasks, releases, tracks, beats, posts, comments, likes. Projects are visible to their members.",
            "Telegram chat number and language: only if you connect the bot yourself, to send notifications.",
            "IP address: to protect sign-in and sign-up from guessing and mass accounts. We do not save it in the database, but it may stay in the hosting provider's technical logs.",
            "Date and version of your consent: to prove it was given.",
          ],
        },
        {
          title: "Legal basis",
          list: [
            "Users in Russia: your consent (Article 6 of Federal Law No. 152-FZ).",
            "Users in the EU: performance of a contract, because the service cannot work without your account and content (Article 6(1)(b) GDPR). Protection from abuse is a legitimate interest (6(1)(f)). Photo and Telegram: consent (6(1)(a)).",
            "Account data is required: an account cannot be created without it. Photo and Telegram are optional.",
          ],
        },
        {
          title: "Who receives it",
          text: ["We do not sell data or give it to advertising networks. These companies process it to run the service:"],
          list: [
            "Render (USA): server and website; traffic goes through Cloudflare (USA).",
            "Neon (USA): database.",
            "Backblaze (USA, storage in the EU): audio and other files.",
            "Brevo (France): emails with codes.",
            "Telegram: notifications, if you connect the bot, and delivery of data requests to the service owner.",
            "GitHub (USA): the Android app checks for updates there, so GitHub sees the IP address.",
          ],
        },
        {
          title: "Transfers abroad",
          text: [
            "The service's database and servers are outside Russia. If you are in Russia and this does not suit you, please do not sign up.",
            "Some of these companies are in the USA, so data may be processed outside your country. Transfers from the EU rely on the European Commission's standard contractual clauses in the contracts with these companies. Ask for a copy through a data request.",
          ],
        },
        {
          title: "How long we keep it",
          list: [
            "Account data: while the account exists.",
            "Sign-in on a device: up to 60 days without use.",
            "A code from an email works for 15 minutes.",
            "When you ask us to delete the account, we delete the data within 30 days.",
          ],
        },
        {
          title: "Cookies and browser storage",
          text: [
            "We set only necessary cookies. You cannot stay signed in without them, so there is no banner with a choice. We have no analytics and no advertising cookies.",
          ],
          list: [
            "access_token: proves you are signed in, lives for a few hours.",
            "refresh_token: keeps you signed in, lives for up to 60 days.",
            "Browser storage (localStorage): language, theme, volume, list view, hidden hints, and a copy of your tasks and profile for up to 7 days so the site opens at once. The copy is removed when you sign out.",
          ],
        },
        {
          title: "Videos from other sites",
          text: [
            "Learning contains videos from YouTube, Rutube and VK Video. YouTube preview images load from Google's servers, so Google sees your IP address. The player loads only after you press a video: that site may then set its own cookies under its own rules.",
          ],
        },
        {
          title: "Your rights",
          text: [
            "Send a data request to get a copy of your data, correct it, delete it, restrict or object to its processing, move it elsewhere or withdraw consent. Withdrawal does not undo what was done before it. We answer within 10 working days.",
            "You can change your username, email and photo in the settings, and disconnect Telegram there.",
            "You can complain to a supervisory authority: Roskomnadzor in Russia, the data protection authority of your country in the EU.",
            "We make no automated decisions that affect your rights and do no profiling.",
          ],
        },
        {
          title: "Age",
          text: ["The service is meant for people aged 16 and over. If you are younger, a parent or guardian must give consent."],
        },
        {
          title: "Changes",
          text: ["If the policy changes, a new date appears here. We announce important changes in the app."],
        },
      ],
    },
    consent: {
      title: "Consent to personal data processing",
      sections: [
        {
          title: "Who I give consent to",
          text: [
            "Freely, of my own will and in my own interest, I consent to the processing of my personal data by the owner of TrackFlow.",
          ],
        },
        {
          title: "What data",
          list: [
            "username, email address, IP address;",
            "profile photo, if I upload one;",
            "Telegram chat number and language, if I connect the bot;",
            "what I add to the service: tasks, tracks, posts, comments and more.",
          ],
        },
        {
          title: "What for",
          list: [
            "to create my account, sign me in and restore access;",
            "to let me and my team work on projects;",
            "to send codes and the notifications I turned on;",
            "to protect the service from abuse.",
          ],
        },
        {
          title: "What may be done with the data",
          text: [
            "Collecting, recording, organising, storing, correcting, using, passing to the companies listed below, blocking and deleting, by computer programs.",
            "I agree that the data is processed by Render, Cloudflare, Neon, Backblaze, Brevo and, if I connect the bot, Telegram, including abroad: in the USA and the EU. I know that the database is outside Russia.",
          ],
        },
        {
          title: "Term and withdrawal",
          text: [
            "The consent is valid while my account exists. I can withdraw it at any time through the \"Data request\" form. After that the account and data are deleted within 30 days: the service cannot work without them.",
          ],
        },
      ],
    },
  },
};
