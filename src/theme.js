// Dark from 8pm to 6am local time; otherwise follow the system setting.
(function(){var h=new Date().getHours(),m=window.matchMedia('(prefers-color-scheme: dark)');
function set(){var d=h>=20||h<6||m.matches;document.documentElement.classList.toggle('dark',d)}
set();m.addEventListener&&m.addEventListener('change',set);})();
