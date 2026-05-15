import { useState, useRef } from "react";

const css = `
@import url('https://fonts.googleapis.com/css2?family=EB+Garamond:wght@400;600;700&display=swap');

*{
  box-sizing:border-box;
}

body{
  margin:0;
  background:#dfe5ea;
  font-family:'EB Garamond', serif;
}

.hb-wrap{
  width:100%;
  min-height:100vh;

  display:flex;
  justify-content:center;
  align-items:center;

  padding:40px;
}

/* BOOK */

.book{
  position:relative;

  width:1250px;
  height:760px;

  perspective:5000px;
}

/* BOOK SHADOW */

.book::before{
  content:"";

  position:absolute;

  inset:12px;

  border-radius:16px;

  background:#ececec;

  box-shadow:
    0 15px 35px rgba(0,0,0,0.10);

  z-index:0;
}

/* SPREAD */

.spread{
  position:relative;

  width:100%;
  height:100%;

  display:flex;

  z-index:2;
}

/* LEFT PAGE */

.left-page{
  width:50%;
  height:100%;

  background:
    linear-gradient(
      to right,
      #efefef 0%,
      white 12%
    );

  border-radius:16px 0 0 16px;

  border:1px solid #d7d7d7;
  border-right:none;

  overflow:hidden;

  padding:2rem;

  position:relative;

  z-index:1;
}

/* RIGHT AREA */

.page-area{
  position:relative;

  width:50%;
  height:100%;

  perspective:5000px;
}

/* FIRST PAGE */

.single{
  width:50%;
  margin-left:auto;
}

/* UNDER PAGE */

.page-under{
  position:absolute;
  inset:0;

  background:
    linear-gradient(
      to left,
      #efefef 0%,
      white 12%
    );

  border-radius:0 16px 16px 0;

  border:1px solid #d7d7d7;

  overflow:hidden;

  padding:2rem;

  z-index:1;
}

/* FLIP PAGE */

.page-flip{
  position:absolute;
  inset:0;

  background:
    linear-gradient(
      to left,
      #efefef 0%,
      white 12%
    );

  border-radius:0 16px 16px 0;

  border:1px solid #d7d7d7;

  overflow:hidden;

  padding:2rem;

  z-index:10;

  transform-origin:left center;

  transform-style:preserve-3d;

  backface-visibility:hidden;
}

/* PAPER SHADOW */

.page-flip::before{
  content:"";

  position:absolute;

  top:0;
  right:0;

  width:120px;
  height:100%;

  background:
    linear-gradient(
      to left,
      rgba(0,0,0,0.22),
      transparent
    );

  opacity:0;

  transition:.3s;
}

/* NEXT */

.flip-next{
  animation:
    realisticBookFlip
    .95s
    cubic-bezier(.25,.8,.25,1)
    forwards;
}

.flip-next::before{
  opacity:1;
}

@keyframes realisticBookFlip{

  0%{
    transform:
      perspective(5000px)
      rotateY(0deg);

    box-shadow:none;
  }

  15%{
    transform:
      perspective(5000px)
      rotateY(-8deg);
  }

  35%{
    transform:
      perspective(5000px)
      rotateY(-22deg);
  }

  55%{
    transform:
      perspective(5000px)
      rotateY(-48deg);

    box-shadow:
      -20px 12px 40px rgba(0,0,0,0.22);
  }

  75%{
    transform:
      perspective(5000px)
      rotateY(-72deg);
  }

  100%{
    transform:
      perspective(5000px)
      rotateY(-92deg);

    opacity:.92;
  }
}

/* PREVIOUS */

.flip-prev{
  animation:
    realisticBookReturn
    .95s
    cubic-bezier(.25,.8,.25,1)
    forwards;
}

.flip-prev::before{
  opacity:1;
}

@keyframes realisticBookReturn{

  0%{
    transform:
      perspective(5000px)
      rotateY(-92deg);

    opacity:.92;
  }

  25%{
    transform:
      perspective(5000px)
      rotateY(-70deg);
  }

  50%{
    transform:
      perspective(5000px)
      rotateY(-42deg);

    box-shadow:
      -20px 12px 40px rgba(0,0,0,0.22);
  }

  75%{
    transform:
      perspective(5000px)
      rotateY(-16deg);
  }

  100%{
    transform:
      perspective(5000px)
      rotateY(0deg);

    opacity:1;
  }
}

/* HEADER */

.head{
  display:flex;
  align-items:center;
  justify-content:space-between;

  border-bottom:3px double #1a4f2a;

  padding-bottom:12px;

  margin-bottom:20px;
}

.logo{
  width:56px;
  height:56px;

  border-radius:50%;

  background:#1a4f2a;
}

.head-center{
  flex:1;
  text-align:center;
}

.school{
  margin:0;

  font-size:18px;
  font-weight:700;

  color:#1a4f2a;
}

.address{
  margin-top:4px;

  font-size:12px;

  color:#666;
}

/* CONTENT */

.content{
  min-height:560px;
}

.title{
  font-size:22px;
  font-weight:700;

  color:#1a4f2a;

  margin-bottom:16px;
}

.p{
  font-size:15px;

  line-height:2;

  text-align:justify;
}

/* FOOTER */

.footer{
  border-top:1px solid #ddd;

  margin-top:20px;

  padding-top:14px;
}

.nav{
  display:flex;
  justify-content:space-between;
  align-items:center;
}

.btn{
  border:none;

  background:#1a4f2a;

  color:white;

  padding:10px 24px;

  border-radius:6px;

  cursor:pointer;

  font-size:14px;
}

.btn:disabled{
  background:#bbb;
  cursor:default;
}

.dots{
  display:flex;
  gap:8px;
}

.dot{
  width:10px;
  height:10px;

  border-radius:50%;

  background:#cfcfcf;

  cursor:pointer;
}

.dot.active{
  background:#1a4f2a;

  transform:scale(1.25);
}
`;

const pages = [
  {
    title:"Introduction",
    body:"First page appears on the RIGHT SIDE only like a real book cover."
  },

  {
    title:"Student Discipline",
    body:"When clicking next, the page peels naturally while the next page stays underneath."
  },

  {
    title:"Major Offenses",
    body:"The center spine never moves. Only the page itself flips like a real handbook."
  },

  {
    title:"Due Process",
    body:"Previous animation smoothly returns the page from left to right."
  }
];

const Header = () => (
  <div className="head">

    <div className="logo"/>

    <div className="head-center">
      <p className="school">
        Marcelino Fule Memorial College
      </p>

      <p className="address">
        Alaminos, Laguna
      </p>
    </div>

    <div className="logo"/>

  </div>
);

export default function Handbook(){

  const total = pages.length;

  const [current,setCurrent] = useState(0);

  const [display,setDisplay] = useState(0);

  const [anim,setAnim] = useState("");

  const busy = useRef(false);

  const flipTo = (next:number) => {

    if(
      busy.current ||
      next < 0 ||
      next >= total ||
      next === current
    ) return;

    busy.current = true;

    const isNext = next > current;

    if(isNext){

      setAnim("flip-next");

      setTimeout(()=>{

        setDisplay(next);

        setCurrent(next);

        setAnim("");

        busy.current = false;

      },900);

    }else{

      setDisplay(next);

      setAnim("flip-prev");

      setTimeout(()=>{

        setCurrent(next);

        setAnim("");

        busy.current = false;

      },900);
    }
  };

  const currentPage = pages[display];
  const prevPage = pages[display - 1];

  return(
    <>
      <style>{css}</style>

      <div className="hb-wrap">

        <div className="book">

          <div className="spread">

            {/* LEFT PAGE */}

            {current > 0 && (

              <div className="left-page">

                <Header/>

                <div className="content">

                  {prevPage && (
                    <>
                      <div className="title">
                        {prevPage.title}
                      </div>

                      <div className="p">
                        {prevPage.body}
                      </div>
                    </>
                  )}

                </div>

              </div>
            )}

            {/* RIGHT SIDE */}

            <div
              className={`
                page-area
                ${current === 0 ? "single" : ""}
              `}
            >

              {/* PAGE UNDER */}

              <div className="page-under">

                <Header/>

                <div className="content">

                  <div className="title">
                    {currentPage.title}
                  </div>

                  <div className="p">
                    {currentPage.body}
                  </div>

                </div>

                <div className="footer">

                  <div className="nav">

                    <button
                      className="btn"
                      disabled={current===0}
                      onClick={()=>flipTo(current-1)}
                    >
                      ← Previous
                    </button>

                    <div className="dots">

                      {pages.map((_,i)=>(
                        <div
                          key={i}
                          className={\`dot \${i===current ? "active" : ""}\`}
                          onClick={()=>flipTo(i)}
                        />
                      ))}

                    </div>

                    <button
                      className="btn"
                      disabled={current===total-1}
                      onClick={()=>flipTo(current+1)}
                    >
                      Next →
                    </button>

                  </div>

                </div>

              </div>

              {/* FLIPPING PAGE */}

              <div className={\`page-flip \${anim}\`}>

                <Header/>

                <div className="content">

                  <div className="title">
                    {currentPage.title}
                  </div>

                  <div className="p">
                    {currentPage.body}
                  </div>

                </div>

              </div>

            </div>

          </div>

        </div>

      </div>
    </>
  );
}